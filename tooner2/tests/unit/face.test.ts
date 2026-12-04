// Face rig (C6): faces made from sliders - styles, views (features slide round, far eye hides), ages from one face, keyable sliders,
// put on a character (bound to the head bone, replaces the plain head), blinks + lip-sync keys.
import { describe, expect, it } from "vitest";
import { emptyScene } from "../../src/core/doc";
import { addStickPerson } from "../../src/core/stickPerson";
import { rigOf, setRig } from "../../src/core/rig";
import { AGES, DEFAULT_FACE, FACE_STYLES, addFace, autoBlink, envelope, facePieces, faceOfChar, lipSync, setFace } from "../../src/core/face";
import { applyPose, getProp, setKey } from "../../src/core/anim";

const names = (a: number, p = {}) => facePieces({ ...DEFAULT_FACE, ...p }, a).map((q) => q.name);
describe("face rig", () => {
  it("every style draws a head with eyes and a mouth from the front", () => {
    for (const st of FACE_STYLES) { const n = names(0, st.p); expect(n, st.id).toContain("Head"); expect(n.some((q) => q.startsWith("Eye")), st.id).toBe(true); expect(n.some((q) => /Mouth|Beak/.test(q)), st.id).toBe(true); }
  });
  it("knows the view: two eyes from the front, one from the side, none from the back", () => {
    const eyes = (a: number) => new Set(names(a).filter((q) => q.startsWith("Eye white")).map((q) => q.slice(-1))).size;
    expect(eyes(0)).toBe(2); expect(eyes(90)).toBe(1); expect(eyes(180)).toBe(0);
    const ex = (a: number) => { const p = facePieces(DEFAULT_FACE, a).find((q) => q.name === "Eye white L")!; return Number(p.d.split(" ")[1]); };
    expect(ex(40)).toBeGreaterThan(ex(0));      // turning: the eye slides round the head
  });
  it("baby, young man and elder from one face by sliders only", () => {
    const P = (id: string) => facePieces({ ...DEFAULT_FACE, ...AGES.find((a) => a.id === id)!.p }, 0), size = (ps: ReturnType<typeof P>) => ps.find((q) => q.name === "Eye white L")!.d;
    const baby = P("baby"), young = P("young"), elder = P("elder");
    expect(size(baby)).not.toBe(size(young));
    expect(elder.some((q) => q.name === "Forehead line")).toBe(true); expect(young.some((q) => q.name === "Forehead line")).toBe(false);
    expect(elder.some((q) => q.name === "Glasses")).toBe(true); expect(baby.some((q) => q.name === "Beard")).toBe(false);
  });
  it("on a stick person: replaces the plain head, bound to the head bone, follows the view; sliders are keys", () => {
    const { scene, id } = addStickPerson(emptyScene(), 500, 800, 300); let { scene: s, id: fid } = addFace(scene, id, "anime");
    expect(faceOfChar(s, id)).toBe(fid); const r = rigOf(s.nodes[id])!;
    expect(r.parts.find((p) => p.node === fid)?.bone).toBe("head");
    expect(Object.values(s.nodes).some((n) => n.parent === id && n.name === "Head")).toBe(false);
    const kids0 = (s.nodes[fid] as { children: string[] }).children.length; expect(kids0).toBeGreaterThan(5);
    s = setRig(s, id, (q) => ({ ...q, view: 90 }));
    expect((s.nodes[fid] as { children: string[] }).children.filter((c) => c.includes("Eye_white")).length).toBe(1);      // from the side: one eye
    s = { ...s, anim: { fps: 24, frames: 48, tracks: {} } }; s = setKey(s, fid, "face.smile", 0, -1); s = setKey(s, fid, "face.smile", 20, 1);
    expect(getProp(applyPose(s, 10).nodes[fid], "face.smile")).toBeCloseTo(0, 1);
    s = setFace(s, fid, { age: 0 }); expect(getProp(s.nodes[fid], "face.age")).toBe(0);
  });
  it("auto blinks and lip-sync write keys", () => {
    const { scene, id } = addFace({ ...emptyScene(), anim: { fps: 24, frames: 120, tracks: {} } }, null, "round"), K = (s: typeof scene, i: string, p: string, f: number, v: number) => setKey(s, i, p, f, v);
    const b = autoBlink(scene, id, 0, 120, K).anim!.tracks[id]["face.blink"]; expect(b.filter((k) => k.v === 1).length).toBeGreaterThanOrEqual(2);
    const sr = 4800, sm = new Float32Array(sr); for (let i = 2400; i < 4800; i++) sm[i] = Math.sin(i / 3) * 0.8;      // silence then a voice
    const env = envelope(sm, sr, 24); expect(env[2]).toBe(0); expect(env[18]).toBeGreaterThan(0.5);
    const o = lipSync(scene, id, env, 0, K).anim!.tracks[id]["face.open"]; expect(o.find((k) => k.f === 0)!.v).toBe(0); expect(o.some((k) => k.f >= 12 && (k.v as number) > 0.5)).toBe(true);
  });
});
