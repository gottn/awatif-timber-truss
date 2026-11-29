// Golden layer 3: the 2018 course project's truss through the whole tool, with
// EN 1990 recommended factors. No published answer exists for this design, so the
// test holds the parts together: equilibrium, superposition, the oracle on the
// governing members, and each joint and bearing against its own inputs.
import { beforeAll, describe, expect, test } from "vitest";
import { createEngine } from "awatif/plugin/skills/awatif-model/scripts/engine";
import model from "../examples/lnu-truss/model";
import oracle from "./fixtures/oracle/eurocodepy-members.json";
import { designTruss, endForce, fasteners, type Analysis, type TrussDesign } from "../src";

let design: TrussDesign;
let analyze: (name: string) => Promise<Analysis>;
const ULS2 = "ULS 1.35 G + 1.5 S";

beforeAll(async () => {
  const engine = await createEngine(model);
  analyze = async (name) => {
    if (engine.getAll().activeLoad === name) return engine.getAll();
    const next = engine.next();
    engine.setActiveLoad(name);
    return next;
  };
  design = await designTruss(model, analyze);
});

const sum = (a: Analysis, point: number, lines: number[]) =>
  lines.reduce((s, l) => { const f = endForce(a, model, l, point).force; return [s[0] + f[0], s[1] + f[1]]; }, [0, 0]);

describe("the 2018 course project's truss, designed by the tool", () => {
  test("combinations: eq. (6.10), kmod from the shortest load in each", () => {
    expect(design.combinations.map((c) => [c.name, c.duration, c.kmod])).toEqual([
      ["ULS 1.35 G", "permanent", 0.6],
      [ULS2, "medium-term", 0.8],
      ["SLS 1 G + 1 S", "medium-term", 0.8],
    ]);
  });

  test("member end forces balance the reaction at the heel and each other at point 7", async () => {
    const a = await analyze(ULS2);
    const node = (p: number) => a.geometryMapping.pointToNodes.get(p)![0];
    const heel = sum(a, 1, [1, 5]);
    const R = a.reactions[node(1)];
    expect(heel[0] + R[0]).toBeCloseTo(0, 4);
    expect(heel[1] + R[2]).toBeCloseTo(0, 4);
    const seven = sum(a, 7, [5, 6, 8, 9]);
    expect(seven[0]).toBeCloseTo(0, 4);
    expect(seven[1]).toBeCloseTo(0, 4);
  });

  test("superposition: the combination run equals 1.35 G + 1.5 S", async () => {
    const [u, g, s] = [await analyze(ULS2), await analyze("G"), await analyze("S")].map((a) => endForce(a, model, 1, 1).force);
    expect(u[0]).toBeCloseTo(1.35 * g[0] + 1.5 * s[0], 6);
    expect(u[1]).toBeCloseTo(1.35 * g[1] + 1.5 * s[1], 6);
  });

  test("governing members agree with eurocodepy at the same stations", () => {
    const cases: [string, string, "check1" | "check3" | "check4"][] = [
      ["top chord 1-2", "6.23", "check3"], ["top chord 1-2", "6.35", "check4"], ["bottom chord 1-7", "6.17", "check1"], ["web 7-2", "6.23", "check3"],
    ];
    for (const [name, id, key] of cases) {
      const check = design.members.find((m) => m.name === name)!.checks.find((c) => c.id === id)!;
      const fixture = oracle.cases.find((c) => c.id === name)!;
      expect(check.combination).toBe(ULS2);
      // a changed design moves the stations: then rerun scripts/oracle.py with the new ones
      const N = check.values.find((x) => /^N[tc],0,d$/.test(x.symbol))!;
      expect(N.symbol === "Nc,0,d" ? -N.value : N.value, `${name} station moved`).toBeCloseTo(fixture.input.N, 9);
      expect(check.utilization).toBeCloseTo(fixture.result[key], 6);
    }
  });

  test("the splice takes the chord's tension; its nails against eq. (8.6) with kmod 0.8", async () => {
    const splice = design.joints.find((j) => j.name === "bottom chord splice")!;
    expect(splice.combination).toBe(ULS2);
    const force = endForce(await analyze(ULS2), model, 12, 8).force;
    expect(force[0]).toBeGreaterThan(25); // pulled apart along the chord
    const nails = splice.checks.find((c) => c.id === "fasteners right chord")!;
    const FvRd = (0.8 * 586.73) / 1.3; // the M2 golden Fv,Rk at this kmod
    const perNail = (Math.hypot(...force) * 1e3) / 60;
    // the shear across the joint line puts a small moment on the plate, which loads the outer nails a little more
    expect(nails.utilization).toBeGreaterThan(perNail / FvRd);
    expect(nails.utilization).toBeLessThan(perNail / FvRd * 1.05);
  });

  test("bearing at the heel: the reaction on 100 mm plus 30 mm, kc,90 = 1.5", async () => {
    const a = await analyze(ULS2);
    const R = a.reactions[a.geometryMapping.pointToNodes.get(1)![0]][2];
    const b = design.bearings.find((x) => x.id === "bearing at 1")!;
    expect(b.utilization).toBeCloseTo((R * 1e3) / (50 * 130) / (1.5 * ((0.8 * 2.5) / 1.3)), 9);
  });

  test("deflection: members, joint slip and bolt clearance", () => {
    const inst = design.sls.find((c) => c.id === "w,inst")!;
    const parts = inst.values.filter((x) => x.symbol.startsWith("w,") || x.symbol === "w clearance");
    expect(parts.every((x) => x.value > 0)).toBe(true);
    expect(parts.some((x) => x.symbol.includes("slip heel"))).toBe(true);
    const total = parts.reduce((s, x) => s + x.value, 0); // characteristic: G + S, both factor 1
    expect(inst.values.find((x) => x.symbol === "winst")!.value).toBeCloseTo(total, 9);
  });

  test("the verdict: the heel's bolts govern, and the report lists every failure", () => {
    expect(design.governing).toBe("heel");
    const failing = [
      ...design.members.filter((m) => m.utilization > 1).map((m) => m.name),
      ...design.joints.filter((j) => j.utilization > 1).map((j) => j.name),
      ...design.bearings.filter((b) => b.utilization > 1).map((b) => b.id),
    ];
    expect(failing).toEqual(["top chord 1-2", "top chord 2-3", "top chord 3-4", "top chord 4-5", "bottom chord splice", "heel", "bearing at 1", "bearing at 5"]);
    expect(fasteners.nefBolts(3, 70, 14)).toBeLessThan(3); // why the heel fails worse than the project found
  });
});
