import { drawView, START_BODIES, PRESETS } from "/home/user/rigtool/tooner2/src/core/bodyCreator";
import fs from "fs";
const out: Record<string, string[]> = {};
for (const [n, P] of [["Theo", PRESETS.stylised], ["Lena", START_BODIES.find((b) => b.n === "Lena")!.p], ["Big Mo", PRESETS.retro], ["Nico", PRESETS.tvflat]] as const) {
  out[n] = [0, 45, 90, 135, 180].map((a) => { const v = drawView(P as any, a); return v.svg + `<path d="${v.outline.head}" fill="${(P as any).skin}" stroke="${(P as any).style.ink}" stroke-width="${(P as any).style.ow}"/>`; });
}
fs.writeFileSync("/tmp/claude-0/s/484530735844/scratchpad/mock/views.json", JSON.stringify(out));
console.log(Object.keys(out), out.Theo[0].slice(0, 200));
