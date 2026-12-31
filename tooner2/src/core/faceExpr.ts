// 😀 Expressions made by hand (owner 2026-12-31: "create exactly the same editor like we have to create face but for editing on the face
// features via sliders, and every setting we made gets saved in Face Key Editor and then we can change the expression on character by
// selecting it"): an expression = the Face Creator settings that differ from the character's own face (OwnExp). It is a normal expression of
// the features it changes (eyes, brows, nose, mouth): drawn by core/faceDraw.ts, keyed as "rig.e.<feature>.<name>", so it blends, moves
// softly to the next one and works with lip-sync, clips and the Face Puppet. It fits any Face Creator head: the same change on that face.
import type { FaceParams } from "./faceCreator/index";
import type { Id, Scene } from "./types";
import { drawnHead, featDiff, LIDS, templateP } from "./faceDraw";
import { FEATS, fxOf, propOf, type Exp, type FFeat, type OwnExp } from "./faceSetup";
import { keyMany, sliders, templateVals, type Template } from "./faceKeys";
import { rigOf, setRig } from "./rig";

export type { OwnExp };
/** the name of the list in the Face Key Editor */
export const MINE = "★ My expressions";
export const SIDES = ["both", "left", "right"] as const;
const same = (a: unknown, b: unknown) => (typeof a === "number" && typeof b === "number" ? Math.abs(a - b) < 1e-6 : JSON.stringify(a ?? null) === JSON.stringify(b ?? null));
/** the character's own face, or null (its head is not from the Face Creator) */
export const faceP = (s: Scene, char: Id): FaceParams | null => { const f = fxOf(s, char)?.frame ?? rigOf(s.nodes[char])?.h360?.frame; return f ? drawnHead(s.nodes[f]) : null; };
/** a name that can be part of a key ("rig.e.mouth.<name>") and is not one of the made expressions */
export function freeName(s: Scene, char: Id, n: string, mine?: string): string {
  const base = n.replace(/[.\u0000]/g, " ").replace(/\s+/g, " ").trim().slice(0, 40) || "My expression", fx = fxOf(s, char), used = new Set(FEATS.flatMap((f) => Object.entries(fx?.exp[f] ?? {}).filter(([e, x]) => !(x.own && e === mine)).map(([e]) => e))); let q = base; for (let i = 2; used.has(q); i++) q = `${base} ${i}`; return q;
}
/** what the editor's face changes against the character's own */
export function exprOf(n: string, P0: FaceParams, P: FaceParams): OwnExp {
  const a = P0 as Record<string, unknown>, b = P as Record<string, unknown>, p: Record<string, unknown> = {}, o: Record<string, unknown> = {}; const skip = new Set(["turn", "kind", "look", "name"]);
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) { if (skip.has(k)) continue; const x = a[k] ?? (k in LIDS ? 0 : k === "xEyes" || k === "xBrows" ? "both" : undefined); if (b[k] === undefined || same(x, b[k])) continue; p[k] = b[k]; if (x !== undefined) o[k] = x; }
  return { n, p, b: o };
}
/** the features an expression changes on this face */
export function featsOf(P: FaceParams, o: OwnExp): FFeat[] {
  const no = (k: string, f: FFeat) => { const v = o.p[k]; return v === "left" ? f.endsWith("R") : v === "right" ? f.endsWith("L") : false; };
  const brows = Object.keys(o.p).some((k) => /brow/i.test(k)); return featDiff(P, o).filter((f) => !(f.startsWith("eye") && no("xEyes", f)) && !(f.startsWith("brow") && no(brows ? "xBrows" : "xEyes", f)));      // (a closing eye takes its own brow along a little)
}
export const ownList = (s: Scene, char: Id): OwnExp[] => fxOf(s, char)?.own ?? [];
/** the expression is there on this character (again under the same name: replaced) */
export function installExp(s: Scene, char: Id, o: OwnExp): Scene {
  const fx = fxOf(s, char), P = faceP(s, char); if (!fx) return s; if (o.mix) return setRig(s, char, (r) => ({ ...r, fx: { ...fx, own: [...(fx.own ?? []).filter((q) => q.n !== o.n), o] } })); if (!P || !Object.keys(o.p).length) return s; const F = new Set(featsOf(P, o)), exp = { ...fx.exp };
  for (const f of FEATS) { const was = exp[f]; if (!was) continue; if (F.has(f)) exp[f] = { ...was, [o.n]: { layers: {}, draw: 1, own: o } as Exp }; else if (was[o.n]?.own) { const { [o.n]: _x, ...rest } = was; void _x; exp[f] = rest; } }
  return setRig(s, char, (r) => ({ ...r, fx: { ...fx, exp, own: [...(fx.own ?? []).filter((q) => q.n !== o.n), o] } }));
}
/** gone from this character: the face keys that used it are taken out too */
export function removeExp(s: Scene, char: Id, n: string): Scene {
  const fx = fxOf(s, char); if (!fx) return s; const exp = { ...fx.exp }, gone = new Set<string>(); for (const f of FEATS) if (exp[f]?.[n]?.own) { const { [n]: _x, ...rest } = exp[f]!; void _x; exp[f] = rest; gone.add(propOf(f, n)); }
  let out = setRig(s, char, (r) => ({ ...r, fx: { ...fx, exp, own: (fx.own ?? []).filter((q) => q.n !== n) }, fv: Object.fromEntries(Object.entries(r.fv ?? {}).filter(([k]) => !gone.has("rig.e." + k))) }));
  const T = out.anim?.tracks[char]; if (T && Object.keys(T).some((k) => gone.has(k))) out = { ...out, anim: { ...out.anim!, tracks: { ...out.anim!.tracks, [char]: Object.fromEntries(Object.entries(T).filter(([k]) => !gone.has(k))) } } };
  return out;
}
/** the expressions of the head before go onto the new head */
export function keepExps(was: Scene, s: Scene, char: Id): Scene { let out = s; for (const o of ownList(was, char)) if (!ownList(out, char).some((q) => q.n === o.n)) out = installExp(out, char, o); return out; }
/** the slider values that show it: this one, every other expression of the face 0 */
export const ownVals = (s: Scene, char: Id, n: string, k = 1): Record<string, number> => ({ ...Object.fromEntries(sliders(s, char).map((q) => [q.prop, 0])), ...templateVals(s, char, { name: n, v: ownList(s, char).find((q) => q.n === n)?.mix ?? {} }, k), ...Object.fromEntries(FEATS.filter((f) => fxOf(s, char)?.exp[f]?.[n]?.own).map((f) => [propOf(f, n), k])) });
/** the character has this expression at frame f (a key); one from another character or from your library comes along */
export function applyOwn(s: Scene, char: Id, f: number, o: OwnExp, k = 1): Scene { const has = ownList(s, char).find((q) => q.n === o.n), q = has && JSON.stringify(has) === JSON.stringify(o) ? s : installExp(s, char, o); return keyMany(q, char, f, ownVals(q, char, o.n, k)); }
/** what the face shows now, as an expression made of the sliders */
export const mixNow = (s: Scene, char: Id, n: string): OwnExp => ({ n, p: {}, b: {}, mix: Object.fromEntries(Object.entries(rigOf(s.nodes[char])?.fv ?? {}).filter(([, v]) => v > 0.01).map(([k, v]) => [k, Math.round(v * 100) / 100])) });
/** a ready expression (Happy, Angry ...) as settings, to go on from there in the editor */
export function startP(s: Scene, char: Id, t: Template): FaceParams | null { const P = faceP(s, char); return P ? templateP(P, Object.entries(templateVals(s, char, t, 1)).map(([k, v]) => { const [, , f, ...e] = k.split("."); return { f: f as FFeat, e: e.join("."), w: v }; })) : null; }
