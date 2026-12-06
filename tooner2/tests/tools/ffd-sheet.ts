// V6 FFD look check: every library clip on a sample blob, frame by frame, as an HTML sheet (inline SVG, the real cage maths).
// npx vite-node tests/tools/ffd-sheet.ts -- OUT.html [clipId ...]   then screenshot it (tests/tools/ffd-sheet-shot.cjs)
import { writeFileSync } from "node:fs";
import { cageField, cageRest, keysAt } from "../../src/core/ffd";
import { CLIPS, clipKeys, clipTr } from "../../src/core/ffdLib";

const args = process.argv.slice(2).filter((a) => a !== "--"), out = args[0] ?? "ffd-sheet.html", only = new Set(args.slice(1));
const W = 120, H = 130, B = { x0: -60, y0: -130, x1: 60, y1: 0 };      // the blob's box: feet on y = 0
// the sample blob: a soft rounded body + eyes + a mouth + a shine (outlines as point lists, densified)
const ring = (cx: number, cy: number, rx: number, ry: number, n = 90, sq = 2.6) => Array.from({ length: n }, (_, i) => { const a = (2 * Math.PI * i) / n, c = Math.cos(a), s = Math.sin(a); return [cx + rx * Math.sign(c) * Math.abs(c) ** (2 / sq), cy + ry * Math.sign(s) * Math.abs(s) ** (2 / sq)] as [number, number]; });
const parts: { pts: [number, number][]; fill: string; stroke?: string; sw?: number; closed?: boolean }[] = [
  { pts: ring(0, -65, 60, 65, 140, 2.4), fill: "#ff8a1f", stroke: "#a2410a", sw: 3 },
  { pts: ring(-20, -96, 16, 22, 40, 2), fill: "#ffd39a" },
  { pts: ring(-18, -70, 7, 9, 24, 2), fill: "#2a1606" }, { pts: ring(18, -70, 7, 9, 24, 2), fill: "#2a1606" },
  { pts: Array.from({ length: 21 }, (_, i) => [-14 + 28 * (i / 20), -48 + 7 * Math.sin((Math.PI * i) / 20)] as [number, number]), fill: "none", stroke: "#2a1606", sw: 3, closed: false },
];
const path = (pts: [number, number][], closed = true) => "M" + pts.map((p) => p[0].toFixed(1) + " " + p[1].toFixed(1)).join(" L") + (closed ? " Z" : "");
function frameSvg(pts: number[], nx: number, ny: number, tr: { x: number; y: number; rot: number; s: number; sx: number; sy: number; op: number }) {
  const w = B.x1 - B.x0, h = B.y1 - B.y0, F = (x: number, y: number): [number, number] => { const d = cageField(pts, nx, ny, "smooth", (x - B.x0) / w, (y - B.y0) / h); return [x + d[0] * w, y + d[1] * h]; };
  const art = parts.map((q) => `<path d="${path(q.pts.map((p) => F(p[0], p[1])), q.closed !== false)}" fill="${q.fill}" stroke="${q.stroke ?? "none"}" stroke-width="${q.sw ?? 0}" stroke-linejoin="round" stroke-linecap="round"/>`).join("");
  const R = cageRest(nx, ny).map(([X, Y], k) => [B.x0 + ((X + 1) / 2) * w + pts[k * 2] * w, B.y0 + ((Y + 1) / 2) * h + pts[k * 2 + 1] * h]);
  let grid = ""; for (let j = 0; j < ny; j++) grid += `<path d="${path(R.slice(j * nx, j * nx + nx) as [number, number][], false)}"/>`; for (let i = 0; i < nx; i++) grid += `<path d="${path(R.filter((_, k) => k % nx === i) as [number, number][], false)}"/>`;
  const dots = R.map((p) => `<rect x="${p[0] - 2}" y="${p[1] - 2}" width="4" height="4"/>`).join("");
  const T = `translate(${tr.x * w} ${tr.y * h}) rotate(${tr.rot} 0 -65) scale(${tr.s * tr.sx} ${tr.s * tr.sy})`;
  return `<svg viewBox="-110 -250 220 270" width="${W}" height="${H * 1.15}"><line x1="-110" x2="110" y1="0" y2="0" stroke="#bbb"/><g transform="${T}" opacity="${tr.op}"><g fill="none" stroke="#5aa0ff" stroke-width="0.8" opacity="0.55">${grid}</g><g fill="#5aa0ff" opacity="0.7">${dots}</g>${art}</g></svg>`;
}
let html = `<html><body style="margin:0;background:#f4f1ea;font:12px system-ui"><div style="padding:8px">`;
for (const c of CLIPS) {
  if (only.size && !only.has(c.id)) continue;
  const keys = clipKeys(c), T = clipTr(c), nx = c.nx ?? 5, ny = c.ny ?? 5, n = 12, fr = Array.from({ length: n }, (_, i) => Math.round((c.len * i) / (n - 1)));
  html += `<div style="display:flex;align-items:center;gap:4px;margin:2px 0;background:#fff;border-radius:8px;padding:2px 6px"><div style="width:120px"><b>${c.name}</b><br><span style="color:#888">${c.sub} · ${c.len} f${c.loop ? " · loop" : ""} · ${keys.length} keys</span></div>`;
  for (const f of fr) { const t = T[f]?.v ?? { x: 0, y: 0, rot: 0, s: 1, sx: 1, sy: 1, op: 1 }; html += `<div style="text-align:center">${frameSvg(keysAt(keys, nx * ny * 2, f), nx, ny, t)}<div style="color:#999">${f}</div></div>`; }
  html += `</div>`;
}
writeFileSync(out, html + "</div></body></html>"); console.log("wrote", out);
