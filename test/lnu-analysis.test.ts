// Golden layer 1: the finite element model in the appendix of the 2018 course
// project (report pages 38-42), solved by core, against the appendix results.
// The appendix works in kN and m with Y vertical; core has Z vertical.
import { expect, test } from "vitest";
import { createEngine } from "awatif/plugin/skills/awatif-model/scripts/engine";
import { timberTruss } from "../src";

const E = 24000; // MPa, the appendix's 24e6 kN/m² for every element
const G = 1e6; // only torsion uses G; out of plane, it just has to be stiff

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
  // lines 1-4 top chord, 5-7 bottom chord, 8-11 webs, as the appendix numbers its elements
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
    { name: "Top chord 50x125", templateId: "timber-truss:member", geometry: [1, 2, 3, 4], params: { b: 50, h: 125, E, G } },
    { name: "Bottom chord 50x100", templateId: "timber-truss:member", geometry: [5, 6, 7], params: { b: 50, h: 100, E, G } },
    { name: "Webs 50x75", templateId: "timber-truss:member", geometry: [8, 9, 10, 11], params: { b: 50, h: 75, E, G } },
  ],
  plugins: [timberTruss],
};

// Appendix results, element by element, in its signs: tension and sagging positive.
// Core's signs are the opposite (compression positive, sagging negative).
const appendix = {
  N: [
    [1, -30.20559, -28.68296], [2, -25.70771, -24.18508], [3, -24.18508, -25.70771], [4, -28.68296, -30.20559],
    [5, 28.15352, 28.15352], [6, 17.71934, 17.71934], [7, 28.15352, 28.15352],
    [8, -6.3937, -6.3937], [9, 8.17742, 8.17742], [10, 8.17742, 8.17742], [11, -6.3937, -6.3937],
  ],
  // [line, max (sagging), min (hogging)]
  M: [[1, 0.92803, -1.22781], [2, 0.92803, -1.22781], [5, 0.32394, -0.29777], [6, 0.16303, -0.29777]],
  // [line, start, end, load perpendicular to the member in kN/m]
  V: [[1, 1.85653, -2.82963, 1.952569245 * Math.cos(Math.atan(0.779807271 / 2.4))], [5, 0.48295, -0.66905, 0.36]],
} as const;

test("core reproduces the appendix forces within 1 %", async () => {
  const results = (await createEngine(model)).getAll();
  expect(results.status.success).toBe(true);

  const forces = (line: number) =>
    results.geometryMapping.lineToElements.get(line)!.map((e) => results.internalForces.get(e)!);
  const near = (got: number, want: number) =>
    expect(Math.abs(got - want), `${got} vs ${want}`).toBeLessThanOrEqual(0.01 * Math.abs(want));

  for (const [line, start, end] of appendix.N) {
    const f = forces(line);
    near(-f[0].N[0], start);
    near(-f[f.length - 1].N[1], end);
  }
  for (const [line, max, min] of appendix.M) {
    const sagging = forces(line).flatMap((f) => f.My.map((m) => -m));
    near(Math.max(...sagging), max);
    near(Math.min(...sagging), min);
  }
  // Core gives each mesh element one shear, the value at its middle, so a line's
  // end shear reads q·Δ/2 below the true end value (Δ: element length).
  for (const [line, start, end, q] of appendix.V) {
    const f = forces(line);
    const span = line === 5 ? 3.2 : 2.523508;
    const half = (q * span) / f.length / 2;
    near(Math.abs(f[0].Vz[0]), Math.abs(start) - half);
    near(Math.abs(f[f.length - 1].Vz[1]), Math.abs(end) - half);
  }

  // Equilibrium: the two vertical reactions carry the whole load (report p9: R1 = 11.583 kN)
  const total = 4 * Math.hypot(2.4, 0.779807271) * 1.952569245 + 9.6 * 0.36;
  const lift = [1, 5].map((p) => results.reactions[results.geometryMapping.pointToNodes.get(p)![0]][2]);
  near(lift[0] + lift[1], total);
  near(lift[0], 11.583);
});
