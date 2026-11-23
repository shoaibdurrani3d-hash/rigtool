// Phase 14K item 2: an SVG object that comes in as several layers is built as ONE group, so it moves / scales in one click.
//  (a) names: layers called `NN-<role>-<Name>[-part|-shapes|-propN]` that share the same <Name> (04-mid-YardBack-part, 05-mid-YardBack-part,
//      06-mid-YardBack-shapes) become the group <Name>;
//  (b) a top-level SVG group with named sub-groups (ids; the 14F "Split into parts" data: pathGroup / groupNames) becomes a group of those parts.
import { makeGroup } from "./groups";
import { splitParts } from "./vectorSplit";
import type { Layer, Project, ShapeLayer } from "./types";

const SUFFIX = /^(part|shapes?|props?|parts?)\d*$/i;
const NN_ROLE = /^\d+[-_ ]+([A-Za-z]+)[-_ ]+(.+)$/;
// the object a layer belongs to, from its name ("04-mid-YardBack-part" -> "YardBack"); null when the name has no object part
// the role word of `NN-<role>-<Name>` ("01-sky-Stars" -> "sky"), lower case; null when the name has none
export const roleOf = (name: string): string | null => NN_ROLE.exec(name.trim())?.[1].toLowerCase() ?? null;
export function objectNameOf(name: string): string | null {
  const m = NN_ROLE.exec(name.trim());
  if (!m) return null;
  const bits = m[2].split(/[-_ ]+/).filter(Boolean);
  while (bits.length && SUFFIX.test(bits[bits.length - 1])) bits.pop();            // -part, -shapes, -prop3, -part2
  return bits.length ? bits.join("-") : null;
}
const REAL_NAME = (n: string) => !!n && !/^part \d+$/i.test(n);
// does this layer have named sub-groups worth a group of their own?
export const hasNamedParts = (l: ShapeLayer) => !!l.pathGroup && new Set(l.pathGroup).size > 1 && (l.groupNames || []).filter(REAL_NAME).length >= 2;

export interface GroupOpts { byName?: boolean; bySubgroups?: boolean }
// layers (back to front, as imported) -> the same layers plus the groups, as one list to add to the project
export function groupImported(p: Project, layers: ShapeLayer[], opts: GroupOpts = {}): Layer[] {
  const byName = opts.byName !== false, bySub = opts.bySubgroups !== false;
  const tmp = { ...p, layers: [] as Layer[] } as Project;
  // units: one entry per imported layer, a layer split into parts + its group (b) counts as one unit (its group)
  const units: { id: string; name: string }[] = [];
  for (const l of layers) {
    if (bySub && hasNamedParts(l)) {
      const parts = splitParts(l);
      tmp.layers.push(...parts);
      const gid = makeGroup(tmp, parts.map((q) => q.id), l.name)!;
      units.push({ id: gid, name: l.name });
    } else { tmp.layers.push(l); units.push({ id: l.id, name: l.name }); }
  }
  if (byName) {
    const by = new Map<string, string[]>();
    for (const u of units) { const o = objectNameOf(u.name); if (o) (by.get(o) || by.set(o, []).get(o)!).push(u.id); }
    for (const [name, ids] of by) if (ids.length >= 2) makeGroup(tmp, ids, name);
  }
  return tmp.layers;
}
