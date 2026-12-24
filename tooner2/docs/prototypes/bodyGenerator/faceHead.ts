import { engine, HUMAN_STARTS, randomHuman } from "../../../src/core/faceCreator";
// the face as two pictures for the body: hair behind the body, the face in front (its own neck and shirt left out: the body draws those)
export function faceHead(P0: any, id: string) { const E = engine(), P = E.derive ? { ...E.defaults(), ...P0 } : P0, r = E.render(P, { id, layers: true }), s = r.svg, i = s.indexOf(">") + 1, inner = s.slice(i, s.lastIndexOf("</svg>"));
  const j = inner.search(/<g data-layer="/), pre = j < 0 ? inner : inner.slice(0, j), parts = j < 0 ? [] : inner.slice(j).split(/(?=<g data-layer=")/), name = (q: string) => /^<g data-layer="([^"]*)"/.exec(q)?.[1] || "";
  const back = parts.filter(q => ["Aura", "Hair back"].includes(name(q))).join(""), front = parts.filter(q => !["Aura", "Hair back", "Neck", "Shirt"].includes(name(q))).join(""), G = r.G, Q = r.P;
  return { back: back ? back : "", front: pre + front, names: parts.map(name), top: G.top, chinY: G.chinY, cx: 0, faceH: G.chinY - G.top, nx: G.nx, jy: G.jy, P: Q, lw: 0.4 + Q.outline * 2.6 }; }
export { HUMAN_STARTS, randomHuman, engine };
