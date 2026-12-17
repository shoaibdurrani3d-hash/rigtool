// 3D-9 FBX import (owner 2026-12-16: "Build 3D-9", mockup tests/browser/mockups-3d9.html sheet 4; Cartoon Animator takes FBX from Mixamo /
// ActorCore through 3DXchange - ours reads it directly). Binary (zlib arrays) and text FBX. The skeleton (every Model joint: LimbNode,
// Null / Root above them) and its animation curves (Lcl Translation / Lcl Rotation, with PreRotation / PostRotation and the rotation
// order) become the same joints + frames a BVH file gives, so the BVH pipeline (joint names matched for Mixamo, ActorCore / Character
// Creator, Unreal, Blender - motion3d ALIAS - and the finger joints) does the rest. Scaling is left out (the motion is fitted by leg length).

export interface FbxNode { name: string; props: (number | string | bigint | number[] | bigint[] | Uint8Array)[]; kids: FbxNode[] }
export interface Parsed { joints: { name: string; parent: number; off: number[]; ch: string[]; end?: number[] }[]; frames: number[][]; dt: number; rest?: number[] }

// ---------------- binary ----------------
const MAGIC = "Kaydara FBX Binary";
export const isBinaryFbx = (b: Uint8Array) => b.length > 27 && String.fromCharCode(...b.subarray(0, 18)) === MAGIC;
async function inflate(data: Uint8Array): Promise<Uint8Array> {
  const ds = new (globalThis as unknown as { DecompressionStream: new (f: string) => TransformStream<Uint8Array, Uint8Array> }).DecompressionStream("deflate");
  const out = new Response(new Blob([data as BlobPart]).stream().pipeThrough(ds)); return new Uint8Array(await out.arrayBuffer());
}
async function parseBinary(b: Uint8Array): Promise<FbxNode[]> {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength), ver = dv.getUint32(23, true), big = ver >= 7500, td = new TextDecoder();
  let p = 27;
  const u = () => { if (big) { const v = Number(dv.getBigUint64(p, true)); p += 8; return v; } const v = dv.getUint32(p, true); p += 4; return v; };
  const arr = async (kind: string): Promise<number[] | bigint[]> => {
    const n = dv.getUint32(p, true), enc = dv.getUint32(p + 4, true), clen = dv.getUint32(p + 8, true); p += 12;
    let raw = b.subarray(p, p + clen); p += clen; if (enc === 1) raw = await inflate(raw);
    const d = new DataView(raw.buffer, raw.byteOffset, raw.byteLength), out: (number | bigint)[] = [];
    for (let i = 0; i < n; i++) out.push(kind === "f" ? d.getFloat32(i * 4, true) : kind === "d" ? d.getFloat64(i * 8, true) : kind === "l" ? d.getBigInt64(i * 8, true) : kind === "i" ? d.getInt32(i * 4, true) : d.getUint8(i));
    return out as number[] | bigint[];
  };
  const node = async (): Promise<FbxNode | null> => {
    const end = u(), np = u(); u(); const nl = b[p++]; if (end === 0) return null;
    const name = td.decode(b.subarray(p, p + nl)); p += nl; const props: FbxNode["props"] = [];
    for (let i = 0; i < np; i++) {
      const t = String.fromCharCode(b[p++]);
      if (t === "Y") { props.push(dv.getInt16(p, true)); p += 2; } else if (t === "C") { props.push(b[p]); p += 1; } else if (t === "I") { props.push(dv.getInt32(p, true)); p += 4; }
      else if (t === "F") { props.push(dv.getFloat32(p, true)); p += 4; } else if (t === "D") { props.push(dv.getFloat64(p, true)); p += 8; } else if (t === "L") { props.push(dv.getBigInt64(p, true)); p += 8; }
      else if (t === "S" || t === "R") { const n = dv.getUint32(p, true); p += 4; const raw = b.subarray(p, p + n); p += n; props.push(t === "S" ? td.decode(raw).replace(/\u0000\u0001/g, "::") : raw); }
      else props.push(await arr(t));
    }
    const kids: FbxNode[] = []; while (p < end) { const k = await node(); if (!k) break; kids.push(k); } p = end;
    return { name, props, kids };
  };
  const out: FbxNode[] = []; while (p < b.length - 13) { const n = await node(); if (!n) break; out.push(n); }
  return out;
}
// ---------------- text ----------------
function parseText(t: string): FbxNode[] {
  let p = 0; const N = t.length;
  const ws = (nl: boolean) => { for (;;) { const c = t[p]; if (c === ";") { while (p < N && t[p] !== "\n") p++; continue; } if (c === " " || c === "\t" || c === "\r" || (nl && c === "\n")) { p++; continue; } return; } };
  const value = (): string | number => {
    if (t[p] === '"') { const e = t.indexOf('"', p + 1); const s = t.slice(p + 1, e); p = e + 1; return s.replace(/\u0000\u0001/g, "::"); }
    const m = /^[^,\s{}]+/.exec(t.slice(p, p + 64)); const w = m ? m[0] : ""; p += w.length || 1; const n = Number(w); return w !== "" && Number.isFinite(n) ? n : w;
  };
  const nodes = (): FbxNode[] => {
    const out: FbxNode[] = [];
    for (;;) {
      ws(true); if (p >= N) return out; if (t[p] === "}") { p++; return out; }
      const m = /^([A-Za-z0-9_|]+)\s*:/.exec(t.slice(p, p + 80)); if (!m) { while (p < N && t[p] !== "\n") p++; continue; }
      p += m[0].length; const props: (string | number)[] = []; ws(false);
      while (p < N && t[p] !== "\n" && t[p] !== "{" && t[p] !== "}") { props.push(value()); ws(false); if (t[p] === ",") { p++; ws(true); } }
      let kids: FbxNode[] = []; if (t[p] === "{") { p++; kids = nodes(); }
      const a = kids.find((k) => k.name === "a"); const n: FbxNode = { name: m[1], props: typeof props[0] === "string" && /^\*\d+$/.test(props[0]) && a ? [a.props as number[]] : props, kids };
      out.push(n);
    }
  };
  return nodes();
}
export async function parseFbx(buf: ArrayBuffer | Uint8Array): Promise<FbxNode[]> {
  const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  return isBinaryFbx(b) ? parseBinary(b) : parseText(new TextDecoder().decode(b));
}

// ---------------- the skeleton animation ----------------
const kid = (n: FbxNode | undefined, name: string) => n?.kids.find((k) => k.name === name);
const kidsOf = (n: FbxNode | undefined, name: string) => n?.kids.filter((k) => k.name === name) ?? [];
const idOf = (v: unknown) => String(v);
const nm = (v: unknown) => { const s = String(v ?? ""); const i = s.indexOf("::"); return i >= 0 ? (s.startsWith("Model::") || s.startsWith("AnimCurveNode::") ? s.slice(i + 2) : s.slice(0, i)) : s; };
const nums = (v: unknown): number[] => (Array.isArray(v) ? (v as (number | bigint)[]).map(Number) : typeof v === "number" || typeof v === "bigint" ? [Number(v)] : []);
type V3 = [number, number, number]; type M3 = number[];      // 3x3 row-major
const D = Math.PI / 180, TICK = 46186158000;
const mul = (a: M3, b: M3): M3 => { const o: M3 = new Array(9).fill(0); for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c]; return o; };
const tr3 = (a: M3): M3 => [a[0], a[3], a[6], a[1], a[4], a[7], a[2], a[5], a[8]];
const rx = (d: number): M3 => { const c = Math.cos(d * D), s = Math.sin(d * D); return [1, 0, 0, 0, c, -s, 0, s, c]; };
const ry = (d: number): M3 => { const c = Math.cos(d * D), s = Math.sin(d * D); return [c, 0, s, 0, 1, 0, -s, 0, c]; };
const rz = (d: number): M3 => { const c = Math.cos(d * D), s = Math.sin(d * D); return [c, -s, 0, s, c, 0, 0, 0, 1]; };
// FBX euler (deg) in a rotation order (0 XYZ = X first, then Y, then Z: R = Rz Ry Rx; 1 XZY; 2 YZX; 3 YXZ; 4 ZXY; 5 ZYX)
export function euler(e: V3, order = 0): M3 {
  const X = rx(e[0]), Y = ry(e[1]), Z = rz(e[2]), seq = [[X, Y, Z], [X, Z, Y], [Y, Z, X], [Y, X, Z], [Z, X, Y], [Z, Y, X]][order] ?? [X, Y, Z];
  return mul(seq[2], mul(seq[1], seq[0]));
}
// R = Rz(a) Ry(b) Rx(c) -> [a, b, c] (BVH "Zrotation Yrotation Xrotation")
export function toZYX(R: M3): V3 {
  const sb = Math.max(-1, Math.min(1, -R[6])), b = Math.asin(sb);
  if (Math.abs(sb) > 0.99999) return [Math.atan2(-R[1], R[4]) / D, b / D, 0];
  return [Math.atan2(R[3], R[0]) / D, b / D, Math.atan2(R[7], R[8]) / D];
}
interface Curve { t: number[]; v: number[]; def: number }
const sample = (c: Curve, t: number) => { const T = c.t, V = c.v; if (!T.length) return c.def; if (t <= T[0]) return V[0]; if (t >= T[T.length - 1]) return V[V.length - 1]; let lo = 0, hi = T.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (T[m] <= t) lo = m; else hi = m; } const u = (t - T[lo]) / (T[hi] - T[lo] || 1); return V[lo] + (V[hi] - V[lo]) * u; };
export function fbxToParsed(doc: FbxNode[]): Parsed & { nJoints: number; fps: number } {
  const objs = doc.find((n) => n.name === "Objects"), conns = kidsOf(doc.find((n) => n.name === "Connections"), "C");
  const P70 = (n: FbxNode) => { const o: Record<string, (string | number)[]> = {}; for (const q of kidsOf(kid(n, "Properties70") ?? kid(n, "Properties60"), "P").concat(kidsOf(kid(n, "Properties60"), "Property"))) o[String(q.props[0])] = q.props.slice(4).map((x) => (typeof x === "bigint" ? Number(x) : (x as number))); return o; };
  const models = new Map<string, { name: string; type: string; p: Record<string, (string | number)[]> }>();
  for (const m of kidsOf(objs, "Model")) { const type = String(m.props[2] ?? ""); if (/mesh|camera|light/i.test(type)) continue; models.set(idOf(m.props[0]), { name: nm(m.props[1]), type, p: P70(m) }); }
  const cnodes = new Map<string, { kind: string; def: Record<string, number> }>(), curves = new Map<string, Curve>();
  for (const n of kidsOf(objs, "AnimationCurveNode")) { const p = P70(n), def: Record<string, number> = {}; for (const k of Object.keys(p)) if (/^d\|/.test(k)) def[k.slice(2)] = Number(p[k][0] ?? 0); cnodes.set(idOf(n.props[0]), { kind: nm(n.props[1]), def }); }
  for (const n of kidsOf(objs, "AnimationCurve")) curves.set(idOf(n.props[0]), { t: nums(kid(n, "KeyTime")?.props[0]).map((x) => x / TICK), v: nums((kid(n, "KeyValueFloat") ?? kid(n, "KeyValueDouble"))?.props[0]), def: Number(kid(n, "Default")?.props[0] ?? 0) });
  // the first animation layer of the first stack (a file with several takes)
  const parentOf = new Map<string, string>(), tchan = new Map<string, Record<string, string>>(), mchan = new Map<string, Record<string, string>>(), layerOf = new Map<string, string>();
  const stacks = kidsOf(objs, "AnimationStack").map((n) => idOf(n.props[0])), layers = kidsOf(objs, "AnimationLayer").map((n) => idOf(n.props[0]));
  for (const c of conns) { const [k, a0, b0, prop] = c.props, a = idOf(a0), b = idOf(b0);
    if (k === "OO" && models.has(a) && models.has(b)) parentOf.set(a, b);
    else if (k === "OO" && cnodes.has(a) && layers.includes(b)) layerOf.set(a, b);
    else if (k === "OO" && layers.includes(a) && stacks.includes(b)) layerOf.set(a, b);
    else if (k === "OP" && curves.has(a) && cnodes.has(b)) { const o = tchan.get(b) ?? {}; o[String(prop).replace(/^d\|/, "")] = a; tchan.set(b, o); }
    else if (k === "OP" && cnodes.has(a) && models.has(b)) { const o = mchan.get(b) ?? {}; o[String(prop)] = a; mchan.set(b, o); } }
  const layer0 = layers.find((l) => layerOf.get(l) === stacks[0]) ?? layers[0];
  const useNode = (cn: string) => !layer0 || !layerOf.has(cn) || layerOf.get(cn) === layer0;
  // joints: every model that is a LimbNode, or has one below it; parents before children
  const ids = [...models.keys()], hasLimb = new Set<string>();
  for (const id of ids) if (/limb|root|skeleton/i.test(models.get(id)!.type) || /limb/i.test(models.get(id)!.type)) for (let q: string | undefined = id; q; q = parentOf.get(q)) hasLimb.add(q);
  const order: string[] = [], seen = new Set<string>(); const visit = (id: string) => { if (seen.has(id)) return; const pa = parentOf.get(id); if (pa && hasLimb.has(pa)) visit(pa); seen.add(id); order.push(id); };
  for (const id of ids) if (hasLimb.has(id)) visit(id);
  const chan = (id: string, prop: string, axis: string, fallback: number) => { const cn = mchan.get(id)?.[prop]; if (!cn || !useNode(cn)) return null; const cv = tchan.get(cn)?.[axis]; const c = cv ? curves.get(cv) : undefined; return c ? c : { t: [], v: [], def: cnodes.get(cn)?.def[axis] ?? fallback }; };
  const v3 = (p: Record<string, (string | number)[]>, k: string): V3 => { const a = p[k]; return a ? [Number(a[0]) || 0, Number(a[1]) || 0, Number(a[2]) || 0] : [0, 0, 0]; };
  let t0 = Infinity, t1 = -Infinity; for (const c of curves.values()) if (c.t.length) { t0 = Math.min(t0, c.t[0]); t1 = Math.max(t1, c.t[c.t.length - 1]); }
  if (!Number.isFinite(t0)) { t0 = 0; t1 = 0; }
  const fps = 30, dt = 1 / fps, nF = Math.max(1, Math.round((t1 - t0) * fps) + 1);
  const idx = new Map(order.map((id, i) => [id, i])), joints: Parsed["joints"] = [], getters: ((t: number) => { T: V3; R: M3 })[] = [], animT: boolean[] = [];
  for (const id of order) {
    const m = models.get(id)!, p = m.p, T0 = v3(p, "Lcl Translation"), R0 = v3(p, "Lcl Rotation"), pre = euler(v3(p, "PreRotation")), post = tr3(euler(v3(p, "PostRotation"))), ro = Number(p.RotationOrder?.[0] ?? 0);
    const ct = ["X", "Y", "Z"].map((a, i) => chan(id, "Lcl Translation", a, T0[i])), cr = ["X", "Y", "Z"].map((a, i) => chan(id, "Lcl Rotation", a, R0[i]));
    const hasT = ct.some((c) => c && c.t.length > 1 && Math.max(...c.v) - Math.min(...c.v) > 1e-4);
    getters.push((t) => { const T = ct.map((c, i) => (c ? sample(c, t) : T0[i])) as V3, E = cr.map((c, i) => (c ? sample(c, t) : R0[i])) as V3; return { T, R: mul(pre, mul(euler(E, ro), post)) }; });
    animT.push(hasT);
    const pa = parentOf.get(id); joints.push({ name: m.name, parent: pa !== undefined && idx.has(pa) ? idx.get(pa)! : -1, off: T0, ch: hasT ? ["Xposition", "Yposition", "Zposition", "Zrotation", "Yrotation", "Xrotation"] : ["Zrotation", "Yrotation", "Xrotation"] });
  }
  const row = (t: number | null): number[] => { const out: number[] = [];
    getters.forEach((g, i) => { const j = joints[i]; let T: V3, R: M3; if (t === null) { const p = models.get(order[i])!.p; T = v3(p, "Lcl Translation"); R = mul(euler(v3(p, "PreRotation")), mul(euler(v3(p, "Lcl Rotation"), Number(p.RotationOrder?.[0] ?? 0)), tr3(euler(v3(p, "PostRotation"))))); } else ({ T, R } = g(t));
      if (animT[i]) out.push(T[0] - j.off[0], T[1] - j.off[1], T[2] - j.off[2]); out.push(...toZYX(R)); });
    return out; };
  const frames: number[][] = []; for (let f = 0; f < nF; f++) frames.push(row(t0 + f * dt));
  return { joints, frames, dt, rest: row(null), nJoints: joints.length, fps };
}
