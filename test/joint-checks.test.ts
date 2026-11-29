// The joint pieces on their own, against values written out by hand from EN 1995-1-1.
import { describe, expect, test } from "vitest";
import { EN338, checkJoint, fasteners as F, plateForces, type JointInput } from "../src";

describe("Table 8.2, nails without predrilling", () => {
  test("ρk ≤ 420, d < 5 mm, along and across the grain", () => {
    expect(F.nailMinimums(3.1, 350, 0)).toEqual({ a1: 31, a2: 15.5, a3t: 46.5, a3c: 31, a4t: 15.5, a4c: 15.5 });
    const across = F.nailMinimums(3.1, 350, 90);
    expect(across.a1).toBeCloseTo(15.5, 9);
    expect(across.a4t).toBeCloseTo(7 * 3.1, 9);
  });
  test("d ≥ 5 mm, and the 420 < ρk ≤ 500 column (C50)", () => {
    expect(F.nailMinimums(5, 350, 0).a1).toBe(60);
    expect(F.nailMinimums(5, 350, 90).a4t).toBeCloseTo(50, 9);
    expect(F.nailMinimums(3, 430, 0)).toEqual({ a1: 45, a2: 21, a3t: 60, a3c: 45, a4t: 21, a4c: 21 });
    expect(() => F.nailMinimums(3, 520, 0)).toThrow(/predrilled/);
  });
});

describe("Table 8.4, bolts", () => {
  test("loaded and unloaded ends", () => {
    expect(F.boltMinimums(12, 0, 0)).toMatchObject({ a1: 60, a2: 48, a3t: 84, a4t: 36, a4c: 36 });
    // a3,c applies from 90° to 270° between the force and the end
    expect(F.boltMinimums(12, 0, 90).a3c).toBeCloseTo(84, 9);
    expect(F.boltMinimums(10, 0, 0).a3t).toBe(80); // 7d is less than 80 mm
    expect(F.boltMinimums(12, 0, 120).a3c).toBeCloseTo((1 + 6 * Math.sin((120 * Math.PI) / 180)) * 12, 9);
    expect(F.boltMinimums(12, 0, 180).a3c).toBe(48);
  });
});

describe("effective numbers", () => {
  test("Table 8.1 interpolated, eq. (8.17)", () => {
    expect(F.kefNails(14 * 3, 3)).toBe(1);
    expect(F.kefNails(12, 1)).toBeCloseTo(0.925, 12);
    expect(F.kefNails(8.5, 1)).toBeCloseTo(0.775, 12);
    expect(F.nefNails(10, 30, 3)).toBeCloseTo(10 ** 0.85, 12);
  });
  test("eq. (8.34) for bolts, never more than n", () => {
    expect(F.nefBolts(4, 100, 12)).toBeCloseTo(4 ** 0.9 * (100 / 156) ** 0.25, 12);
    expect(F.nefBolts(2, 1000, 12)).toBe(2);
  });
});

describe("withdrawal, rope effect and steel plate thickness", () => {
  test("8.3.2(7): full from 12d, (tpen/4d − 2) between 8d and 12d, none below", () => {
    const at = (tpen: number) => F.withdrawalSmoothNail({ d: 3, head: 7, tpen, rhoPoint: 350, rhoHead: 350 }).factor;
    expect(at(36)).toBe(1);
    expect(at(30)).toBeCloseTo(0.5, 12);
    expect(at(24)).toBe(0);
    expect(at(20)).toBe(0);
  });
  test("8.2.2(2): the rope effect is capped at 15 % of the Johansen part for round nails", () => {
    const s = F.singleShear({ fh1: 20, fh2: 20, t1: 30, t2: 30, d: 3, My: 3000, Fax: 1e6, ropeCap: 0.15 });
    expect(s.modes.f).toBeCloseTo(1.15 * s.johansen.f, 9);
  });
  test("8.2.3(1): thin to 0.5d, thick from d, linear between", () => {
    const at = (t: number) => F.steelOuterPlates({ fh2: 20, t2: 60, d: 16, My: 2e5, Fax: 0, ropeCap: 0.25, t });
    expect(at(8).weight).toBe(0);
    expect(at(16).weight).toBe(1);
    expect(at(12).weight).toBeCloseTo(0.5, 12);
    expect(at(12).FvRk).toBeCloseTo((at(8).thin + at(16).thick) / 2, 9);
  });
});

describe("rigid plate", () => {
  const square: [number, number][] = [[-50, -50], [-50, 50], [50, -50], [50, 50]];
  test("collinear groups are centric", () => {
    const p = plateForces([
      { origin: [0, 0], angle: 0, fasteners: square.map(([x, y]) => [x + 100, y] as [number, number]), force: [10, 0] },
      { origin: [0, 0], angle: 180, fasteners: square.map(([x, y]) => [x + 100, y] as [number, number]) },
    ]);
    expect(p.moment).toBeCloseTo(0, 9);
    expect(p.groups[0].fasteners[0].magnitude).toBeCloseTo(2.5, 9);
  });
  test("an offset balancing group: the moment is shared by polar moment, at right angles to each radius", () => {
    // A at (0, 0) carries 10 kN along x; B balances it 100 mm higher: M = 100 · 10 = 1000 kN·mm,
    // equal polar moments (20 000 mm²) take -500 each; at r = (50, 50): (-500 / 20 000) · (-50, 50) = (1.25, -1.25)
    const p = plateForces([
      { origin: [0, 0], angle: 0, fasteners: square, force: [10, 0] },
      { origin: [0, 100], angle: 0, fasteners: square },
    ]);
    expect(p.moment).toBeCloseTo(1000, 9);
    const corner = p.groups[0].fasteners[3]; // local (50, 50)
    expect(corner.force[0]).toBeCloseTo(2.5 + 1.25, 9);
    expect(corner.force[1]).toBeCloseTo(-1.25, 9);
  });
  test("exactly one group balances", () => {
    expect(() => plateForces([{ origin: [0, 0], angle: 0, fasteners: square }, { origin: [0, 0], angle: 0, fasteners: square }])).toThrow(/exactly one/);
  });
});

describe("joint checks", () => {
  // a web pulling 5 kN at right angles off a 45 x 200 chord with two rows of bolts at y = ±40
  const chord = { b: 45, h: 200, timber: EN338.C24 };
  const joint = (shears?: [number, number]): JointInput => ({
    name: "web", kind: "bolted-steel", plate: { t: 6 }, bolt: { d: 12, fu: 400 },
    groups: [
      { name: "web", member: { b: 45, h: 120, timber: EN338.C24 }, origin: [0, 0], angle: 90, fasteners: [[100, 0], [160, 0]], force: [0, 5] },
      { name: "chord", member: chord, origin: [-300, 0], angle: 0, ends: false, shears, fasteners: [[270, -40], [330, -40], [270, 40], [330, 40]] },
    ],
  });
  const context = { kmod: 0.8, gammaM: { connection: 1.3, plywood: 1.2 }, trussLength: 12 };
  test("8.1.4: he from the loaded edge to the farthest bolt, eq. (8.4)", () => {
    const split = checkJoint(joint(), context).checks.find((c) => c.id === "splitting chord")!;
    // the web pulls the chord up (+y): he = 100 + 40 = 140; F90,Rk = 14 · 45 · √(140 / (1 − 0.7))
    const F90Rd = (0.8 * 14 * 45 * Math.sqrt(140 / 0.3)) / 1.3;
    expect(split.utilization).toBeCloseTo(5e3 / F90Rd, 9);
    const withShears = checkJoint(joint([-2, 3]), context).checks.find((c) => c.id === "splitting chord")!;
    expect(withShears.utilization).toBeCloseTo(3e3 / F90Rd, 9); // eq. (8.3)
  });
  test("9.2.1(8): Fr,d = 1.0 + 0.1 L, short-term in service class 2", () => {
    const c = checkJoint(joint(), context).checks.find((x) => x.id === "9.2.1(8)")!;
    expect(c.values.find((x) => x.symbol === "Fr,d")!.value).toBeCloseTo(2.2, 12);
    expect(c.values.find((x) => x.symbol === "kmod")!.value).toBe(0.9);
  });
  test("steel plates are left to EN 1993 in the notes", () => {
    expect(checkJoint(joint(), context).notes.join(" ")).toMatch(/EN 1993/);
  });
});
