// Golden layer 1: an independent frame analysis of this truss, with its own
// sections and E = 24 GPa, rebuilt in core and solved, against that analysis's
// results. The reference works in kN and m with Y vertical; core has Z vertical.
import { expect, test } from "vitest";
import { createEngine } from "awatif/plugin/skills/awatif-model/scripts/engine";
import { EN338, finkTruss, stationsOf, type Analysis } from "../src";
import { plugins } from "./plugins";

// The reference's 24e6 kN/m² for every element; only torsion uses G, and out of
// the plane it just has to be stiff
const material = { ...EN338.C24, name: "reference", source: "reference frame analysis", E0mean: 24000, Gmean: 1e6 };

const model = {
  points: [
    [0, 0, 0],
    [2.4, 0, 0.779807271],
    [4.8, 0, 1.559614542],
    [7.2, 0, 0.779807271],
    [9.6, 0, 0],
    [6.4, 0, 0],
    [3.2, 0, 0],
  ] as [number, number, number][],
  // lines 1-4 top chord, 5-7 bottom chord, 8-11 webs, as the reference numbers its elements
  lines: [
    [1, 2], [2, 3], [3, 4], [4, 5],
    [1, 7], [7, 6], [6, 5],
    [7, 2], [7, 3], [6, 3], [6, 4],
  ] as [number, number][],
  supports: [
    { name: "Roller", templateId: "point-support", geometry: [1], params: { type: "x-roller" } },
    { name: "Pin", templateId: "point-support", geometry: [5], params: { type: "pinned" } },
  ],
  releases: [
    { name: "Heel left", templateId: "releases", geometry: [1], params: { type: "start" } },
    { name: "Apex", templateId: "releases", geometry: [3], params: { type: "start" } },
    { name: "Heel right", templateId: "releases", geometry: [7], params: { type: "end" } },
    { name: "Webs", templateId: "releases", geometry: [8, 9, 10, 11], params: { type: "both-ends" } },
  ],
  loads: [
    { name: "Top chord G+S", templateId: "distributed-load", geometry: [1, 2, 3, 4], params: { w: -1.952569245, direction: "global-z" } },
    { name: "Bottom chord G", templateId: "distributed-load", geometry: [5, 6, 7], params: { w: -0.36, direction: "global-z" } },
  ],
  mesh: [
    { name: "Chords", templateId: "line-mesh", geometry: [1, 2, 3, 4, 5, 6, 7], params: { divisions: 40 } },
  ],
  design: [
    { name: "Top chord 50x125", templateId: "timber-truss:member", geometry: [1, 2, 3, 4], params: { b: 50, h: 125, material } },
    { name: "Bottom chord 50x100", templateId: "timber-truss:member", geometry: [5, 6, 7], params: { b: 50, h: 100, material } },
    { name: "Webs 50x75", templateId: "timber-truss:member", geometry: [8, 9, 10, 11], params: { b: 50, h: 75, material } },
  ],
  plugins,
};

// Reference results, element by element, in its signs: tension and sagging positive.
// Core's signs are the opposite (compression positive, sagging negative).
const reference = {
  N: [
    [1, -30.20559, -28.68296], [2, -25.70771, -24.18508], [3, -24.18508, -25.70771], [4, -28.68296, -30.20559],
    [5, 28.15352, 28.15352], [6, 17.71934, 17.71934], [7, 28.15352, 28.15352],
    [8, -6.3937, -6.3937], [9, 8.17742, 8.17742], [10, 8.17742, 8.17742], [11, -6.3937, -6.3937],
  ],
  // [line, max (sagging), min (hogging)]
  M: [[1, 0.92803, -1.22781], [2, 0.92803, -1.22781], [5, 0.32394, -0.29777], [6, 0.16303, -0.29777]],
  // [line, start, end]
  V: [[1, 1.85653, -2.82963], [5, 0.48295, -0.66905]],
} as const;

function expectReference(results: Analysis) {

  const forces = (line: number) =>
    results.geometryMapping.lineToElements.get(line)!.map((e) => results.internalForces.get(e)!);
  const near = (got: number, want: number) =>
    expect(Math.abs(got - want), `${got} vs ${want}`).toBeLessThanOrEqual(0.01 * Math.abs(want));

  const ends = (line: number) => {
    const s = stationsOf({ elementIndices: results.geometryMapping.lineToElements.get(line)!, elementForces: forces(line) }, 1);
    return [s[0], s[s.length - 1]];
  };
  for (const [line, start, end] of reference.N) {
    const [first, last] = ends(line);
    near(first.N, start);
    near(last.N, end);
  }
  for (const [line, max, min] of reference.M) {
    const sagging = forces(line).flatMap((f) => f.My.map((m) => -m));
    near(Math.max(...sagging), max);
    near(Math.min(...sagging), min);
  }
  // Core gives each mesh element one shear, at its middle; stationsOf rebuilds
  // the end shears, which the reference gives exactly.
  for (const [line, start, end] of reference.V) {
    const elementIndices = results.geometryMapping.lineToElements.get(line)!;
    const stations = stationsOf({ elementIndices, elementForces: forces(line) }, line === 5 ? 3.2 : Math.hypot(2.4, 0.779807271));
    near(Math.abs(stations[0].Vz), Math.abs(start));
    near(Math.abs(stations[stations.length - 1].Vz), Math.abs(end));
  }

  // Equilibrium: the two vertical reactions carry the whole load (R1 = 11.583 kN)
  const total = 4 * Math.hypot(2.4, 0.779807271) * 1.952569245 + 9.6 * 0.36;
  const lift = [1, 5].map((p) => results.reactions[results.geometryMapping.pointToNodes.get(p)![0]][2]);
  near(lift[0] + lift[1], total);
  near(lift[0], 11.583);
}

test("core reproduces the reference forces within 1 %", async () => {
  const results = (await createEngine(model)).getAll();
  expect(results.status.success).toBe(true);
  expectReference(results);
});

test("finkTruss builds the reference model: the same forces", async () => {
  const fe = finkTruss({
    span: 9.6, pitch: 18, spacing: 1.2, serviceClass: 1, divisions: 40,
    topChord: { b: 50, h: 125, material }, bottomChord: { b: 50, h: 100, material }, webs: { b: 50, h: 75, material },
    loads: { roof: 0.6, ceiling: 0.3, snow: { load: 1.08, action: "snow", duration: "medium-term" } },
  });
  fe.loadCombinations.push({ name: "reference", factors: { G: 1, S: 1 } }); // the reference takes G + S unfactored
  const engine = await createEngine({ ...fe, plugins });
  const next = engine.next();
  engine.setActiveLoad("reference");
  const results = await next;
  expect(results.status.success).toBe(true);
  expectReference(results);
});
