// 3D-9 FBX import: one skeleton motion (Mixamo joint names, with finger joints) written as BVH, as text FBX and as binary FBX (zlib
// arrays, a PreRotation on one joint) gives the same clip; the finger joints become finger bends, and on Ben with a bone hand they are
// finger keys (the index curls into the palm at the end).
import { describe, expect, it } from "vitest";
import { emptyScene } from "../../src/core/doc";
import { newAnim } from "../../src/core/anim";
import { applyMotion3D, bvhToClip, fingerOf, M3_DEFAULT, parsedToClip } from "../../src/core/motion3d";
import { euler, fbxToParsed, parseFbx, toZYX } from "../../src/core/fbx";
import { addLayeredCharacter } from "../../src/modes/charExamples";
import { setBoneHand } from "../../src/core/spriteEls";
import { rigOf } from "../../src/core/rig";
import { boneMap } from "../../src/core/boneMap";

type J = { name: string; parent: number; off: [number, number, number]; pre?: [number, number, number] };
const SK: J[] = [];
const add = (name: string, parent: number, off: [number, number, number], pre?: [number, number, number]) => { SK.push({ name, parent, off, pre }); return SK.length - 1; };
{ const hips = add("mixamorig:Hips", -1, [0, 90, 0]), sp = add("mixamorig:Spine", hips, [0, 10, 0]), ch = add("mixamorig:Spine2", sp, [0, 25, 0], [0, 0, 15]), nk = add("mixamorig:Neck", ch, [0, 15, 0]), hd = add("mixamorig:Head", nk, [0, 10, 0]); add("mixamorig:HeadTop_End", hd, [0, 18, 0]);
  for (const [sd, x] of [["Left", 1], ["Right", -1]] as const) {
    const sh = add(`mixamorig:${sd}Shoulder`, ch, [x * 6, 12, 0]), ua = add(`mixamorig:${sd}Arm`, sh, [x * 10, 0, 0]), fa = add(`mixamorig:${sd}ForeArm`, ua, [0, -28, 0]), hn = add(`mixamorig:${sd}Hand`, fa, [0, -25, 0]);
    for (const [f, dx] of [["Thumb", 2.5], ["Index", 1.5], ["Middle", 0.5], ["Ring", -0.5], ["Pinky", -1.5]] as const) { let p = add(`mixamorig:${sd}Hand${f}1`, hn, [x * dx, -8, 0]); for (let i = 2; i <= 4; i++) p = add(`mixamorig:${sd}Hand${f}${i}`, p, [0, -2.5, 0]); }
    const ul = add(`mixamorig:${sd}UpLeg`, hips, [x * 9, -2, 0]), lg = add(`mixamorig:${sd}Leg`, ul, [0, -42, 0]), ft = add(`mixamorig:${sd}Foot`, lg, [0, -42, 0]), tb = add(`mixamorig:${sd}ToeBase`, ft, [0, -4, 12]); add(`mixamorig:${sd}Toe_End`, tb, [0, 0, 6]);
  } }
const N = 31;      // frames at 30 fps
// the full local rotation of joint j at frame f (FBX XYZ euler, deg): legs swing, the left index curls 0 -> 80 deg a joint
const rotOf = (j: number, f: number): [number, number, number] => { const n = SK[j].name, u = f / (N - 1);
  if (/LeftUpLeg/.test(n)) return [30 * Math.sin(u * Math.PI * 2), 0, 0]; if (/RightUpLeg/.test(n)) return [-30 * Math.sin(u * Math.PI * 2), 0, 0];
  if (/LeftHandIndex[123]$/.test(n)) return [80 * u, 0, 0]; if (/Spine2/.test(n)) return [0, 20 * u, 0]; return [0, 0, 0]; };
const hipsT = (f: number): [number, number, number] => [0, 90 - 3 * Math.sin((f / (N - 1)) * Math.PI * 4), (f / (N - 1)) * 120];
// the matrix the joint really turns by (PreRotation x its own rotation)
const fullR = (j: number, f: number) => { const R = euler(rotOf(j, f)); return SK[j].pre ? mul3(euler(SK[j].pre!), R) : R; };
const mul3 = (a: number[], b: number[]) => { const o = new Array(9).fill(0); for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c]; return o; };
function bvhText(): string {
  const kids = (p: number) => SK.map((j, i) => [j, i] as const).filter(([j]) => j.parent === p);
  const node = (i: number, d: string): string => { const j = SK[i], k = kids(i); if (!k.length && i !== 0) return ""; const head = i === 0 ? `ROOT ${j.name}` : `JOINT ${j.name}`;
    const ch = i === 0 ? "CHANNELS 6 Xposition Yposition Zposition Zrotation Yrotation Xrotation" : "CHANNELS 3 Zrotation Yrotation Xrotation";
    const ends = k.filter(([, q]) => !kids(q).length).map(([e]) => `${d}  End Site\n${d}  {\n${d}    OFFSET ${e.off.join(" ")}\n${d}  }\n`).join("");
    return `${d}${head}\n${d}{\n${d}  OFFSET ${i === 0 ? "0 0 0" : j.off.join(" ")}\n${d}  ${ch}\n${k.map(([, q]) => node(q, d + "  ")).join("")}${ends}${d}}\n`; };
  // the BVH joint order is depth first: re-walk in that order
  const order: number[] = []; const walk = (i: number) => { if (i !== 0 && !kids(i).length) return; order.push(i); for (const [, q] of kids(i)) walk(q); }; walk(0);
  const rows2: string[] = []; for (let f = 0; f < N; f++) { const v: number[] = []; for (const i of order) { if (i === 0) v.push(...hipsT(f)); v.push(...toZYX(fullR(i, f))); } rows2.push(v.map((x) => x.toFixed(5)).join(" ")); }
  return `HIERARCHY\n${node(0, "")}MOTION\nFrames: ${N}\nFrame Time: ${1 / 30}\n${rows2.join("\n")}\n`;
}
// ---- the same as FBX: Models + AnimationCurveNodes (T on the hips, R on every joint) + AnimationCurves + Connections ----
const TICK = 46186158000;
type Obj = { name: string; props: (string | number | bigint | { t: "l" | "f" | "d"; v: number[] })[]; kids: Obj[] };
function fbxObjects(): Obj[] {
  let id = 1000; const models: Obj[] = [], cn: Obj[] = [], cv: Obj[] = [], C: Obj[] = [], times = Array.from({ length: N }, (_, f) => Math.round((f / 30) * TICK));
  const P = (n: string, t: string, ...v: (number | string)[]): Obj => ({ name: "P", props: [n, t, "", "A", ...v], kids: [] });
  const curve = (vals: number[]) => { const cid = ++id; cv.push({ name: "AnimationCurve", props: [BigInt(cid), "AnimCurve::", ""], kids: [{ name: "Default", props: [vals[0]], kids: [] }, { name: "KeyTime", props: [{ t: "l", v: times }], kids: [] }, { name: "KeyValueFloat", props: [{ t: "f", v: vals }], kids: [] }] }); return cid; };
  const mid = SK.map(() => ++id), stack = ++id, layer = ++id;
  SK.forEach((j, i) => {
    const p70: Obj[] = [P("Lcl Translation", "Lcl Translation", ...j.off), P("Lcl Rotation", "Lcl Rotation", 0, 0, 0)]; if (j.pre) p70.push(P("PreRotation", "Vector3D", ...j.pre));
    models.push({ name: "Model", props: [BigInt(mid[i]), "Model::" + j.name, "LimbNode"], kids: [{ name: "Properties70", props: [], kids: p70 }] });
    C.push({ name: "C", props: ["OO", BigInt(mid[i]), BigInt(j.parent >= 0 ? mid[j.parent] : 0)], kids: [] });
    const r = ++id; cn.push({ name: "AnimationCurveNode", props: [BigInt(r), "AnimCurveNode::R", ""], kids: [] }); C.push({ name: "C", props: ["OO", BigInt(r), BigInt(layer)], kids: [] }, { name: "C", props: ["OP", BigInt(r), BigInt(mid[i]), "Lcl Rotation"], kids: [] });
    ["X", "Y", "Z"].forEach((a, k) => C.push({ name: "C", props: ["OP", BigInt(curve(Array.from({ length: N }, (_, f) => rotOf(i, f)[k]))), BigInt(r), "d|" + a], kids: [] }));
    if (i === 0) { const t = ++id; cn.push({ name: "AnimationCurveNode", props: [BigInt(t), "AnimCurveNode::T", ""], kids: [] }); C.push({ name: "C", props: ["OO", BigInt(t), BigInt(layer)], kids: [] }, { name: "C", props: ["OP", BigInt(t), BigInt(mid[i]), "Lcl Translation"], kids: [] });
      ["X", "Y", "Z"].forEach((a, k) => C.push({ name: "C", props: ["OP", BigInt(curve(Array.from({ length: N }, (_, f) => hipsT(f)[k]))), BigInt(t), "d|" + a], kids: [] })); }
  });
  C.push({ name: "C", props: ["OO", BigInt(layer), BigInt(stack)], kids: [] });
  const objs: Obj = { name: "Objects", props: [], kids: [...models, { name: "AnimationStack", props: [BigInt(stack), "AnimStack::Take 001", ""], kids: [] }, { name: "AnimationLayer", props: [BigInt(layer), "AnimLayer::BaseLayer", ""], kids: [] }, ...cn, ...cv] };
  return [{ name: "FBXHeaderExtension", props: [], kids: [{ name: "FBXVersion", props: [7400], kids: [] }] }, objs, { name: "Connections", props: [], kids: C }];
}
function fbxText(list: Obj[]): string {
  const val = (v: Obj["props"][number]) => typeof v === "string" ? `"${v}"` : typeof v === "object" ? `*${v.v.length} {\n a: ${v.v.join(",")}\n}` : String(v);
  const node = (o: Obj, d: string): string => { const arr = o.props.find((p) => typeof p === "object") as { v: number[] } | undefined;
    if (arr) return `${d}${o.name}: *${arr.v.length} {\n${d}\ta: ${arr.v.join(",")}\n${d}}\n`;
    return `${d}${o.name}: ${o.props.map(val).join(", ")}${o.kids.length || ["Objects", "Connections", "Properties70", "FBXHeaderExtension"].includes(o.name) ? ` {\n${o.kids.map((k) => node(k, d + "\t")).join("")}${d}}` : ""}\n`; };
  return "; FBX 7.4.0 project file\n" + list.map((o) => node(o, "")).join("");
}
async function deflate(b: Uint8Array): Promise<number[]> { const s = new Blob([b as BlobPart]).stream().pipeThrough(new CompressionStream("deflate")); return [...new Uint8Array(await new Response(s).arrayBuffer())]; }
async function fbxBinary(list: Obj[]): Promise<Uint8Array> {
  const Z = new Map<{ v: number[] }, number[]>(); for (const p of list.flatMap(function all(o: Obj): Obj["props"] { return [...o.props, ...o.kids.flatMap(all)]; })) if (typeof p === "object") { const w = p.t === "f" ? 4 : 8, raw = new DataView(new ArrayBuffer(p.v.length * w)); p.v.forEach((x, i) => (p.t === "f" ? raw.setFloat32(i * 4, x, true) : p.t === "d" ? raw.setFloat64(i * 8, x, true) : raw.setBigInt64(i * 8, BigInt(x), true))); Z.set(p, await deflate(new Uint8Array(raw.buffer))); }
  const parts: number[] = [], enc = new TextEncoder();
  const head = enc.encode("Kaydara FBX Binary  \0"); parts.push(...head, 0x1a, 0x00); const v = new DataView(new ArrayBuffer(4)); v.setUint32(0, 7400, true); parts.push(...new Uint8Array(v.buffer));
  const u32 = (n: number) => { const b = new DataView(new ArrayBuffer(4)); b.setUint32(0, n, true); return [...new Uint8Array(b.buffer)]; };
  const prop = (p: Obj["props"][number]): number[] => {
    if (typeof p === "string") { const s = enc.encode(p.replace("::", "\u0000\u0001")); const [a, b] = p.includes("::") ? p.split("::") : [p, ""]; const sw = p.includes("::") ? enc.encode(b + "\u0000\u0001" + a) : s; return [83, ...u32(sw.length), ...sw]; }
    if (typeof p === "bigint") { const b = new DataView(new ArrayBuffer(8)); b.setBigInt64(0, p, true); return [76, ...new Uint8Array(b.buffer)]; }
    if (typeof p === "number") { if (Number.isInteger(p) && Math.abs(p) < 2 ** 31) return [73, ...u32(p >>> 0)]; const b = new DataView(new ArrayBuffer(8)); b.setFloat64(0, p, true); return [68, ...new Uint8Array(b.buffer)]; }
    const z = Z.get(p)!; return [p.t.charCodeAt(0), ...u32(p.v.length), ...u32(1), ...u32(z.length), ...z];
  };
  const node = (o: Obj, at: number): number[] => {
    const ps = o.props.map(prop), pl = ps.reduce((a, q) => a + q.length, 0), nm = enc.encode(o.name), hdr = 13 + nm.length + pl;
    let body: number[] = []; for (const k of o.kids) body = body.concat(node(k, at + hdr + body.length)); if (o.kids.length) body = body.concat(new Array(13).fill(0));
    return [...u32(at + hdr + body.length), ...u32(ps.length), ...u32(pl), nm.length, ...nm, ...ps.flat(), ...body];
  };
  let out = parts; for (const o of list) out = out.concat(node(o, out.length)); out = out.concat(new Array(13).fill(0), new Array(16).fill(0));
  return new Uint8Array(out);
}
const pos = (c: { j: Record<string, number[]> }, k: string, f: number) => c.j[k].slice(f * 3, f * 3 + 3);

describe("3D-9 FBX import", () => {
  it("finger joint names: Mixamo, Unreal, Character Creator, Blender", () => {
    expect(fingerOf("mixamorig:LeftHandIndex2")).toEqual({ side: "L", f: "index", i: 2 });
    expect(fingerOf("index_03_r")).toEqual({ side: "R", f: "index", i: 3 });
    expect(fingerOf("CC_Base_L_Thumb1")).toEqual({ side: "L", f: "thumb", i: 1 });
    expect(fingerOf("f_pinky.02.L")).toEqual({ side: "L", f: "pinky", i: 2 });
    expect(fingerOf("mixamorig:LeftHand")).toBeNull();
  });
  it("text FBX and binary FBX give the same clip as the BVH (hips path, arms, legs) + finger bends", async () => {
    const bvh = bvhToClip(bvhText(), "m").clip, objs = fbxObjects();
    const t = fbxToParsed(await parseFbx(new TextEncoder().encode(fbxText(objs)))), b = fbxToParsed(await parseFbx(await fbxBinary(objs)));
    expect(t.nJoints).toBe(SK.length); expect(b.nJoints).toBe(SK.length);
    for (const P of [t, b]) { const c = parsedToClip(P, "m").clip; expect(c.n).toBe(bvh.n);
      for (const k of ["hips", "chest", "head", "wL", "kR", "aL", "tR"]) for (const f of [0, 10, c.n - 1]) pos(c, k, f).forEach((v, i) => expect(v).toBeCloseTo(pos(bvh, k, f)[i], 1));
      const ix = c.fc!["L.index"]; expect(ix.slice(0, 3).every((v) => v < 0.05)).toBe(true); expect(ix.slice(-3).every((v) => v > 0.7)).toBe(true);      // 80 deg a joint (the knuckle measured from the palm line: a little less)
      expect(c.fc!["R.index"].slice(-3).every((v) => v < 0.05)).toBe(true); }
  });
  it("on Ben with a bone hand: finger keys (the index curls), the other fingers stay straight", async () => {
    const g = addLayeredCharacter({ ...emptyScene(), anim: newAnim() }), r = rigOf(g.scene.nodes[g.id])!, bm = boneMap(r), part = r.parts.find((q) => q.bone === bm.haL)!.node;
    const s = setBoneHand(g.scene, g.id, part, true), c = parsedToClip(fbxToParsed(await parseFbx(await fbxBinary(fbxObjects()))), "m").clip;
    const out = applyMotion3D(s, g.id, { kind: "bvh", clip: c }, { ...M3_DEFAULT, proj: 0, start: 0, blend: 0, loops: 1 }), tr = out.scene.anim!.tracks[g.id];
    const ix = tr[`rig.fc.${part}.index`], mid = tr[`rig.fc.${part}.middle`];
    expect(Number(ix[0].v)).toBeLessThan(8); expect(Number(ix[ix.length - 1].v)).toBeGreaterThan(70); expect(Math.max(...mid.map((k) => Number(k.v)))).toBeLessThan(8);
  });
});
