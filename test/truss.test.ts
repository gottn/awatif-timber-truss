// Combinations, slip and the Fink generator against values written out by hand.
import { describe, expect, test } from "vitest";
import { clearance, combinations, finkTruss, kdefJoint, recommendedActions, slip, slipModulus, type JointSpec, type LoadCase } from "../src";

const G: LoadCase = { name: "G", action: "permanent", duration: "permanent" };
const S: LoadCase = { name: "S", action: "snow", duration: "short-term" };
const W: LoadCase = { name: "W", action: "wind", duration: "short-term" };

describe("EN 1990 combinations", () => {
  test("eq. (6.10) with snow leading, and the characteristic SLS", () => {
    expect(combinations([G, S], recommendedActions).map((c) => [c.name, c.duration])).toEqual([
      ["ULS 1.35 G", "permanent"], ["ULS 1.35 G + 1.5 S", "short-term"], ["SLS 1 G + 1 S", "short-term"],
    ]);
  });
  test("eqs (6.10a) and (6.10b): ξ = 0.85 on G, ψ0 = 0.5 for snow below 1000 m", () => {
    const c = combinations([G, S], { ...recommendedActions, uls: "6.10a,b" }).filter((x) => x.limitState === "ULS");
    expect(c.map((x) => [x.equation, x.factors])).toEqual([
      ["6.10", { G: 1.35 }], ["6.10a", { G: 1.35, S: 0.75 }], ["6.10b", { G: 0.85 * 1.35, S: 1.5 }],
    ]);
  });
  test("wind adds an uplift case with G favourable", () => {
    const uplift = combinations([G, S, W], recommendedActions).find((x) => x.equation === "6.10, permanent favourable")!;
    expect(uplift.factors).toEqual({ G: 1, W: 1.5 });
    const snowLead = combinations([G, S, W], recommendedActions).find((x) => x.leading === "S" && x.limitState === "ULS")!;
    expect(snowLead.factors).toEqual({ G: 1.35, S: 1.5, W: 1.5 * 0.6 });
  });
});

describe("joint slip", () => {
  const group = (f: [number, number], n: number) => ({
    centroid: [0, 0] as [number, number], polar: 0, force: f, moment: 0,
    fasteners: Array.from({ length: n }, () => ({ local: [0, 0] as [number, number], force: [f[0] / n, f[1] / n] as [number, number], magnitude: Math.hypot(...f) / n, alpha: 0, parallel: 0 })),
  });
  test("virtual work over n equal fasteners is the group's series stiffness n k", () => {
    // 10 kN in the case, 2 kN under the unit load, 4 fasteners of 1000 N/mm: δ = 10 · 2 · 1e3 / (4 · 1000) = 5 mm
    expect(slip([group([10, 0], 4)], [group([2, 0], 4)], [1000])).toBeCloseTo(5, 12);
  });
  test("clearance moves each group once along its permanent force", () => {
    expect(clearance([group([3, 4], 6)], [group([0, 2], 6)], 1)).toBeCloseTo(2 * (4 / 5), 12);
  });
  test("Table 7.1, 7.1(2) and 7.1(3); kdef of the joints, 2.3.2.2", () => {
    const nailed = { kind: "nailed-plywood", nail: { d: 2.65 }, plywood: { rhomean: 560 } } as unknown as JointSpec;
    const bolted = { kind: "bolted-steel", bolt: { d: 14 } } as unknown as JointSpec;
    expect(slipModulus(nailed, 420)).toBeCloseTo((Math.sqrt(420 * 560) ** 1.5 * 2.65 ** 0.8) / 30, 9);
    expect(slipModulus(bolted, 420)).toBeCloseTo((2 * 420 ** 1.5 * 14) / 23, 9);
    expect(kdefJoint(nailed, 1)).toBeCloseTo(2 * Math.sqrt(0.6 * 0.8), 12);
    expect(kdefJoint(bolted, 2)).toBe(0.8);
  });
});

describe("Fink generator", () => {
  const t = finkTruss({
    span: 12, pitch: 25, spacing: 0.6, serviceClass: 2,
    topChord: { b: 45, h: 145, material: "C24" }, bottomChord: { b: 45, h: 145, material: "C24" }, webs: { b: 45, h: 70, material: "C24" },
    loads: { roof: 0.5, ceiling: 0.25, snow: { load: 0.8, action: "snow", duration: "short-term" } },
    splices: [{ line: 6, at: 1 }],
  });
  test("points and lines as the course project numbers them, a splice appended", () => {
    expect(t.points[2]).toEqual([6, 0, 6 * Math.tan((25 * Math.PI) / 180)]);
    expect(t.lines).toHaveLength(12);
    expect(t.lines[5]).toEqual([7, 8]);
    expect(t.lines[11]).toEqual([8, 6]);
    expect(t.points[7][0]).toBeCloseTo(5, 12); // 1 m from point 7 at x = 4
    expect(t.truss.members.find((m) => m.name === "bottom chord 7-6")!.lines).toEqual([6, 12]);
  });
  test("effective lengths follow the bay, not the spliced line", () => {
    const lengths = (line: number) => (t.design.find((d) => d.geometry[0] === line)!.params as { lengths: { y: number } }).lengths.y;
    expect(lengths(6)).toBeCloseTo(4, 12);
    expect(lengths(12)).toBeCloseTo(4, 12);
  });
  test("loads: roof on its surface, snow and ceiling on plan", () => {
    const w = (name: string) => (t.loads.find((l) => l.name === name)!.params as { w: number }).w;
    expect(w("Roof")).toBeCloseTo(-0.5 * 0.6, 12);
    expect(w("Ceiling")).toBeCloseTo(-0.25 * 0.6, 12);
    expect(w("Snow")).toBeCloseTo(-0.8 * 0.6 * Math.cos((25 * Math.PI) / 180), 12);
  });
});
