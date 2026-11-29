// Golden layer 2: the worked example's joints, a nailed plywood splice and a
// bolted steel heel, against independent hand calculations.
import { describe, expect, test } from "vitest";
import expected from "../examples/fink-truss/expected.json";
import { EN338, checkJoint, fasteners, type JointInput } from "../src";

const J = expected.joints;
const value = (joint: { values: { name: string; expected: number }[] }, name: string) =>
  joint.values.find((x) => x.name === name)!.expected;

function jointOf(spec: (typeof J)["nailed splice"]["input"] | (typeof J)["bolted heel"]["input"], name: string): JointInput {
  const member = { b: spec.member.b, h: spec.member.h, timber: EN338[spec.member.material] };
  const groups = spec.groups.map((g) => ({ ...g, member, origin: g.origin as [number, number], fasteners: g.fasteners as [number, number][], force: (g as { force?: [number, number] }).force }));
  return spec.kind === "nailed-plywood"
    ? { name, kind: "nailed-plywood", plywood: (spec as (typeof J)["nailed splice"]["input"]).plywood, nail: (spec as (typeof J)["nailed splice"]["input"]).nail, groups }
    : { name, kind: "bolted-steel", plate: (spec as (typeof J)["bolted heel"]["input"]).plate, bolt: (spec as (typeof J)["bolted heel"]["input"]).bolt, groups };
}
const context = (kmod: number) => ({ kmod, gammaM: { connection: 1.3, plywood: 1.2 }, trussLength: 9.6 });
const find = (values: { symbol: string; value: number }[], symbol: string) => values.find((x) => x.symbol === symbol)!.value;

describe("nailed plywood splice", () => {
  const spec = J["nailed splice"];
  const design = checkJoint(jointOf(spec.input, "splice"), context(spec.input.kmod));
  const nails = design.checks.find((c) => c.id === "fasteners right chord")!;

  test("embedment, yield moment, modes (a), (b) and (f)", () => {
    expect(find(nails.values, "fh,1,k")).toBeCloseTo(value(spec, "fh,1,k plywood"), 3);
    expect(find(nails.values, "fh,2,k")).toBeCloseTo(value(spec, "fh,2,k timber"), 3);
    expect(find(nails.values, "My,Rk")).toBeCloseTo(value(spec, "My,Rk"), 2);
    expect(find(nails.values, "Fv,Rk (a)")).toBeCloseTo(value(spec, "mode (a)"), 0);
    expect(find(nails.values, "Fv,Rk (b)")).toBeCloseTo(value(spec, "mode (b)"), 0);
    // mode (f) with a given Fax,Rk of 347.102 N
    const withGivenFax = fasteners.singleShear({
      fh1: find(nails.values, "fh,1,k"), fh2: find(nails.values, "fh,2,k"), t1: 12, t2: 28, d: 2.65,
      My: find(nails.values, "My,Rk"), Fax: 347.102, ropeCap: 0.15,
    });
    expect(withGivenFax.modes.f).toBeCloseTo(value(spec, "mode (f) with Fax,Rk = 347.102 N"), 2);
  });
  test("withdrawal, modes (c) to (e), the nail capacity, and the joint fails", () => {
    expect(find(nails.values, "Fax,Rk")).toBeCloseTo(value(spec, "Fax,Rk"), 1);
    for (const m of ["c", "d", "e"]) expect(find(nails.values, `Fv,Rk (${m})`)).toBeCloseTo(value(spec, `mode (${m})`), 0);
    expect(find(nails.values, "Fv,Rd")).toBeCloseTo(value(spec, "Fv,Rd per nail"), 0);
    expect(nails.utilization).toBeCloseTo(value(spec, "nail utilization"), 3);
    expect(design.moment).toBeCloseTo(0, 9); // a splice is centric
  });
  test("spacings: a1, and the loaded end distance fails", () => {
    const s = design.checks.find((c) => c.id === "spacing right chord")!;
    expect(find(s.values, "a1 required")).toBeCloseTo(value(spec, "a1 required"), 3);
    expect(find(s.values, "a3,t required")).toBeCloseTo(value(spec, "loaded end a3,t required"), 3);
    expect(s.utilization).toBeCloseTo(39.75 / 30, 6);
  });
  test("plywood plates in tension", () => {
    expect(design.checks.find((c) => c.id === "plates")!.utilization).toBeCloseTo(value(spec, "plywood tension"), 4);
  });
});

describe("bolted steel heel", () => {
  const spec = J["bolted heel"];
  const design = checkJoint(jointOf(spec.input, "heel"), context(spec.input.kmod));
  const { d, fu } = spec.input.bolt;
  const fh0 = fasteners.fh0Bolt(350, d);
  const My = fasteners.yieldMomentBolt(fu, d);
  const plane = (alpha: number) =>
    (0.8 * fasteners.steelOuterPlates({ fh2: fasteners.fhAngle(fh0, fasteners.k90Softwood(d), alpha), t2: 50, d, My, Fax: 0, ropeCap: 0.25, t: 8 }).FvRk) / 1.3;

  test("bolt capacities", () => {
    expect(fh0).toBeCloseTo(value(spec, "fh,0,k"), 3);
    expect(fasteners.k90Softwood(d)).toBeCloseTo(value(spec, "k90"), 6);
    expect(My).toBeCloseTo(value(spec, "My,Rk"), 0);
    const s = fasteners.steelOuterPlates({ fh2: fh0, t2: 50, d, My, Fax: 0, ropeCap: 0.25, t: 8 });
    expect(s.modes.j).toBeCloseTo(value(spec, "mode (j)"), 1);
    expect(s.modes.k).toBeCloseTo(value(spec, "mode (k)"), 1);
    expect(plane(0)).toBeCloseTo(value(spec, "Fv,Rd per shear plane"), 1);
    // at three angles to the grain
    for (const a of [26.95, 61.89, 18.24]) expect(Math.abs(plane(a) / value(spec, `FRd at α = ${a}°`) - 1)).toBeLessThan(2e-4);
  });
  test("plate forces: polar moments and N·e", () => {
    expect(design.groups[0].polar).toBeCloseTo(value(spec, "polar moment, group 1"), 1);
    expect(design.groups[1].polar).toBeCloseTo(value(spec, "polar moment, group 2"), 1);
    expect(Math.abs(design.moment)).toBeCloseTo(value(spec, "plate moment N·e"), 1);
  });
  test("bolt forces by the elastic method, with nef: the heel fails", () => {
    expect(fasteners.nefBolts(3, 70, d)).toBeCloseTo(value(spec, "nef, a row of 3 at a1 = 70 mm"), 4);
    const bolts = design.checks.find((c) => c.id === "fasteners top chord")!;
    expect(bolts.utilization).toBeCloseTo(value(spec, "governing bolt utilization"), 3);
    expect(find(bolts.values, "Fi") * 1e3).toBeCloseTo(value(spec, "governing bolt force"), 0);
    const failing = design.groups.flatMap((g) => g.fasteners).filter((f) => f.utilization > 1);
    expect(failing).toHaveLength(4);
  });
});
