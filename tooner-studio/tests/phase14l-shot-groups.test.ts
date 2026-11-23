// 14L: the shot-pack builder uses the 14K layer groups (objects, Sky / Far, one group per character = rig + face kit).
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { cameraStateAt, makeProjector } from "../src/engine/camera";
import { rigPosed } from "../src/engine/render";
import { buildShotProject, reportRow, REPORT_HEADER, type ShotInput, type ShotJson } from "../src/engine/shotProject";
import { shapeAt } from "../src/engine/vectorLayers";
import { childrenOf } from "../src/engine/groups";
import type { GroupLayer, Layer, Project, RigLayer, ShapeLayer } from "../src/engine/types";
import { buildTemplate } from "../src/facekit/templateGen";

const dir = (...a: string[]) => path.join(__dirname, ...a);
const read = (f: string) => fs.readFileSync(f, "utf8");
const sample = JSON.parse(read(dir("fixtures", "shot-sample.json"))) as ShotJson;
const audio = { src: "data:audio/mpeg;base64,AAAA", name: "s", dur: 3.5, peaks: [0.1] };
const input = (svg: string, group?: boolean): ShotInput => ({
  shot: sample, sceneSvg: svg, audio, group,
  bodies: { rufusOld: read(dir("..", "examples", "assets", "humanoid-felix.svg")) },
  faces: { rufusOld: buildTemplate(read(dir("fixtures", "user-eyes.svg"))) }
});
const yard = read(dir("..", "examples", "assets", "shot-night-yard.svg"));
const foo = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080">
<g id="00-background"><rect width="1920" height="1080" fill="#123"/></g>
<g id="04-mid-Foo-part"><rect x="100" y="100" width="200" height="200" fill="#a33"/></g>
<g id="05-mid-Foo-part"><rect x="400" y="100" width="200" height="200" fill="#3a3"/></g>
<g id="06-mid-Bar"><rect x="800" y="100" width="100" height="100" fill="#33a"/></g>
<g id="08-main-shapes"><rect x="0" y="900" width="1920" height="100" fill="#444"/></g></svg>`;
const groups = (p: Project) => p.layers.filter((l) => l.kind === "group") as (GroupLayer & Layer)[];
const g = (p: Project, n: string) => groups(p).find((x) => x.name === n)!;
const names = (p: Project, id: string) => childrenOf(p, id).map((l) => l.name);

describe("14L shot groups", () => {
  it("sample shot: Sky group, one group per character with rig + face kit", () => {
    const { project, report } = buildShotProject(input(yard));
    expect(names(project, g(project, "Sky").id)).toEqual(["01-sky-prop1", "02-sky-prop2", "03-sky-prop3"]);
    const c = g(project, "rufK");
    expect(names(project, c.id).sort()).toEqual(["rufK", "rufK face"]);
    expect(childrenOf(project, c.id).map((l) => l.kind).sort()).toEqual(["facekit", "rig"]);
    expect(report.groups).toBe(groups(project).length);
    expect(REPORT_HEADER).toContain("groups");
    expect(reportRow(report)[REPORT_HEADER.indexOf("groups")]).toBe(String(report.groups));
    const flat = buildShotProject(input(yard, false)).project;
    expect(groups(flat).length).toBe(0);
    expect(project.layers.length).toBe(flat.layers.length + groups(project).length);
    // the order of the real layers (and keys) is unchanged
    expect(project.layers.filter((l) => l.kind !== "group").map((l) => l.id.replace(/_.*/, "") + l.name)).toEqual(flat.layers.map((l) => l.id.replace(/_.*/, "") + l.name));
  });

  it("NN-mid-Foo-part layers become the group Foo (single layers stay plain)", () => {
    const { project } = buildShotProject(input(foo));
    const F = g(project, "Foo");
    expect(names(project, F.id)).toEqual(["04-mid-Foo-part", "05-mid-Foo-part"]);
    expect(project.layers.find((l) => l.name === "06-mid-Bar")!.parent).toBeUndefined();
    expect(groups(project).map((x) => x.name).sort()).toEqual(["Foo", "rufK"]);
  });

  it("on-screen positions are unchanged by the grouping (<= 0.5 px)", () => {
    for (const svg of [yard, foo]) {
      const a = buildShotProject(input(svg, false)).project, b = buildShotProject(input(svg)).project;
      for (const f of [0, 45, 89]) {
        const t = f / 30, pa = makeProjector(cameraStateAt(a.camera, t), 1920, 1080), pb = makeProjector(cameraStateAt(b.camera, t), 1920, 1080);
        for (const L of a.layers) {
          const M = b.layers.find((l) => l.name === L.name && l.kind === L.kind)!;
          if (L.kind === "shape") {
            const e = shapeAt(L as ShapeLayer, a, t), h = shapeAt(M as ShapeLayer, b, t), c = pa.project([e.x, e.y, e.z])!, d = pb.project([h.x, h.y, h.z])!;
            expect(Math.hypot(c.x - d.x, c.y - d.y)).toBeLessThan(0.5);
            expect(h.depth).toBe(e.depth);
          } else if (L.kind === "rig") {
            const J1 = rigPosed(L as RigLayer, a, t, pa, false)!.J, J2 = rigPosed(M as RigLayer, b, t, pb, false)!.J;
            const v1 = Object.values(J1), v2 = Object.values(J2);       // joint ids are random per build: compare in order
            expect(v1.length).toBe(v2.length);
            v1.forEach((q, i) => { if (q) expect(Math.hypot(q.x - v2[i].x, q.y - v2[i].y)).toBeLessThan(0.5); });
          }
        }
      }
    }
  });

  it("moving the character group moves rig and face kit together; keys stay on the children; save / load", () => {
    const { project } = buildShotProject(input(yard));
    const C = g(project, "rufK"), r = project.layers.find((l) => l.kind === "rig") as RigLayer;
    const pj = makeProjector(cameraStateAt(project.camera, 0), 1920, 1080);
    const before = rigPosed(r, project, 0, pj, false)!.J;
    C.x = 120; C.y = -40;
    const after = rigPosed(r, project, 0, pj, false)!.J;
    const k = Object.keys(before).find((q) => before[q])!;
    expect(after[k].x - before[k].x).not.toBeCloseTo(0, 0);
    const dx = after[k].x - before[k].x, dy = after[k].y - before[k].y;
    for (const q of Object.keys(before)) if (before[q]) { expect(after[q].x - before[q].x).toBeCloseTo(dx, 3); expect(after[q].y - before[q].y).toBeCloseTo(dy, 3); }
    expect(Object.keys(r.tracks || {}).length).toBeGreaterThan(0);
    expect(C.tracks).toBeUndefined();
    const again = JSON.parse(JSON.stringify(project)) as Project;
    expect(again).toEqual(project);
    expect(childrenOf(again, C.id).length).toBe(2);
  });
});
