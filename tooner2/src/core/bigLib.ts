// 📚 The big library (owner 2026-12-31: "you said you have a large library of animations about 3000, where are those"): every usable clip of
// the Carnegie Mellon recordings and of 100STYLE. Too big to load at once, so public/motions holds an index (names, kinds, little pictures) and
// packs of about 70 clips; a pack is read when one of its motions is clicked. Made by scripts/recorded/big.cjs.
import { putRecorded, type RecClip } from "./recorded";
export interface BigItem { id: string; name: string; cat: string; hands: string; n: number; step: number; loop: boolean; post: boolean; around: boolean; pack: number; at: number; size: number; pic: string }
type Row = [string, string, string, string, number, number, number, number, number, number, string];
interface Index { v: number; joints: string[]; clips: Row[] }
let items: BigItem[] = [], joints: string[] = [], idx: Promise<BigItem[]> | null = null; const packs = new Map<number, Promise<Uint8Array>>(), byId = new Map<string, BigItem>();
let read = async (name: string): Promise<Uint8Array> => { const r = await fetch("./motions/" + name); if (!r.ok) throw new Error("motions/" + name + ": " + r.status); return new Uint8Array(await r.arrayBuffer()); };
/** (tests read the files from disk) */
export const bigReader = (f: typeof read): void => { read = f; items = []; idx = null; packs.clear(); byId.clear(); };
async function gunzip(b: Uint8Array): Promise<Uint8Array> { if (b[0] !== 0x1f || b[1] !== 0x8b) return b; return new Uint8Array(await new Response(new Blob([b as BlobPart]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer()); }      // (a server may have unzipped it already)
export function loadBig(): Promise<BigItem[]> {
  return (idx ??= read("index.bin").then(gunzip).then((b) => { const I = JSON.parse(new TextDecoder().decode(b)) as Index; joints = I.joints;
    items = I.clips.map(([id, name, cat, hands, n, step, fl, pack, at, size, pic]) => ({ id: "rec_" + id, name, cat, hands, n, step, loop: !!(fl & 1), post: !!(fl & 2), around: !!(fl & 4), pack, at, size, pic })); for (const i of items) byId.set(i.id, i); return items; }).catch((e) => { idx = null; throw e; }));
}
export const bigNow = (): BigItem[] => items;
/** a clip's numbers: half centimetres from the hips, each row the change of the change; every second frame of a slow motion is filled in on a soft curve */
export function decodeBig(b: Uint8Array, m: BigItem, J: string[]): RecClip {
  let p = m.at; const N = Math.ceil(m.n / m.step), row = (): number[] => { const o = new Array<number>(N); let a = 0, q = 0; for (let i = 0; i < N; i++) { let u = 0, s = 0, c: number; do { c = b[p++]; u |= (c & 127) << s; s += 7; } while (c & 128); const v = u & 1 ? -((u + 1) >>> 1) : u >>> 1, x = v + 2 * a - q; o[i] = x; q = a; a = x; } return o; };
  const wide = (o: number[]): number[] => { if (m.step === 1) return o; const w = new Array<number>(m.n), g = (i: number) => (i < 0 ? 2 * o[0] - o[-i] : i >= N ? 2 * o[N - 1] - o[2 * N - 2 - i] : o[i]); for (let f = 0; f < m.n; f++) { const i = f >> 1; w[f] = f & 1 ? (N > 2 ? (9 * (g(i) + g(i + 1)) - g(i - 1) - g(i + 2)) / 16 : (o[i] + o[Math.min(N - 1, i + 1)]) / 2) : o[i]; } return w; };
  const j: Record<string, number[]> = {}; let hips: number[] = [];
  for (const k of J) { const ax = [wide(row()), wide(row()), wide(row())], o = new Array<number>(m.n * 3); for (let f = 0; f < m.n; f++) for (let i = 0; i < 3; i++) o[f * 3 + i] = ax[i][f] / 2 + (k === "hips" ? 0 : hips[f * 3 + i]); if (k === "hips") hips = o; j[k] = o; }
  const look = wide(row());
  return { id: m.id, name: m.name, cat: m.cat, hands: m.hands, n: m.n, ...(m.loop ? { loop: 1 as const } : {}), ...(m.post ? { post: { neck: 23, head: 19 } } : {}), ...(m.around ? { around: true } : {}), look, j };
}
/** a motion of the big library, read in (null = not one of its ids); from then on recordedOf(id) knows it */
export async function bigClip(id: string): Promise<RecClip | null> {
  await loadBig(); const m = byId.get(id); if (!m) return null; let P = packs.get(m.pack); if (!P) { packs.set(m.pack, (P = read(`p${m.pack}.bin`).then(gunzip))); P.catch(() => packs.delete(m.pack)); if (packs.size > 6) packs.delete(packs.keys().next().value!); }
  return putRecorded(decodeBig(await P, m, joints));
}
const KP = ["hips", "neck", "head", "top", "sR", "eR", "wR", "hR", "kR", "aR", "tR2", "sL", "eL", "wL", "hL", "kL", "aL", "tL2"], PIC = new Map<string, string>();
/** its little stick picture (18 joints, two digits each way) */
export function bigThumb(m: BigItem): string {
  const hit = PIC.get(m.id); if (hit) return hit; const at = (k: string) => { const i = KP.indexOf(k) * 4; return [+m.pic.slice(i, i + 2), +m.pic.slice(i + 2, i + 4)]; }, seg = (ks: string[], c: string) => `<polyline points="${ks.map((k) => at(k).join(",")).join(" ")}" fill="none" stroke="${c}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>`, h = at("head"), t = at("top");
  const u = "data:image/svg+xml;utf8," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="2 -6 92 101"><rect x="-99" y="-99" width="299" height="299" fill="#fff"/>${seg(["sL", "eL", "wL"], "#959595")}${seg(["hL", "kL", "aL", "tL2"], "#959595")}${seg(["hips", "neck", "head"], "#242424")}${seg(["hR", "kR", "aR", "tR2"], "#242424")}${seg(["sR", "eR", "wR"], "#242424")}<circle cx="${(h[0] + t[0]) / 2}" cy="${(h[1] + t[1]) / 2 - 1.5}" r="7" fill="#dfdfdf" stroke="#242424" stroke-width="3"/></svg>`);
  PIC.set(m.id, u); return u;
}
