// The scenarios of core 3.2.0's timber-member tests (Mohamed Adil, MIT), on
// EN 338:2016 values and the per-clause checks, plus the clauses core lacked.
// Expected values are written out from the formulas by hand.
import { describe, expect, test } from "vitest";
import { EN338, checkMember, checks, stationsOf, type Member } from "../src";

const C24 = EN338.C24; // fmk 24, ft0k 14.5, fc0k 21, fvk 4.0, E0,05 7400
const f = { kmod: 0.8, gammaM: 1.3 }; // service class 1, medium-term
const m = { section: { b: 100, h: 200 }, timber: C24, factors: f };
const ft0d = (0.8 * 14.5) / 1.3;
const fc0d = (0.8 * 21) / 1.3;
const fmd = (0.8 * 24) / 1.3; // kh = 1 for h = 200
const fmzd = (0.8 * (150 / 100) ** 0.2 * 24) / 1.3; // kh on b = 100 for bending about z
const id = (list: { id: string; utilization: number }[], key: string) => list.find((c) => c.id === key)!.utilization;

describe("cross-section checks (core 3.2.0 scenarios 1-6, 14, 15)", () => {
  test("1 pure tension: kh on the largest dimension (200 mm, so 1)", () => {
    expect(checks.tension({ N: 100, My: 0, Mz: 0 }, m).utilization).toBeCloseTo(5 / ft0d, 10);
  });
  test("2 pure compression", () => {
    expect(checks.compression({ N: -150, My: 0, Mz: 0 }, m).utilization).toBeCloseTo(7.5 / fc0d, 10);
  });
  test("3 pure bending, eqs (6.11) and (6.12)", () => {
    const b = checks.bending({ N: 0, My: 10, Mz: 0 }, m);
    expect(id(b, "6.11")).toBeCloseTo(15 / fmd, 10);
    expect(id(b, "6.12")).toBeCloseTo((0.7 * 15) / fmd, 10);
  });
  test("4 bending and tension, eq. (6.17)", () => {
    expect(id(checks.tensionBending({ N: 50, My: 5, Mz: 0 }, m), "6.17")).toBeCloseTo(2.5 / ft0d + 7.5 / fmd, 10);
  });
  test("5 bending and compression, eq. (6.19)", () => {
    expect(id(checks.compressionBending({ N: -100, My: 5, Mz: 0 }, m), "6.19")).toBeCloseTo((5 / fc0d) ** 2 + 7.5 / fmd, 10);
  });
  test("6 size effect: kh = (150/100)^0.2 on a 100 mm depth", () => {
    expect(checks.kh(100, 350)).toBeCloseTo(1.0844717711976986, 12);
    expect(checks.kh(50, 350)).toBeCloseTo(1.2457309396155174, 12);
    expect(checks.kh(30, 350)).toBe(1.3); // capped
    expect(checks.kh(150, 350)).toBe(1);
  });
  test("14 biaxial bending: fm,z,d takes kh on the width (core 3.2.0 used the depth's)", () => {
    const b = checks.bending({ N: 0, My: 10, Mz: 3 }, m);
    expect(id(b, "6.11")).toBeCloseTo(15 / fmd + (0.7 * 9) / fmzd, 10);
    expect(id(b, "6.12")).toBeCloseTo((0.7 * 15) / fmd + 9 / fmzd, 10);
  });
  test("15 biaxial bending and tension, eqs (6.17) and (6.18)", () => {
    const t = checks.tensionBending({ N: 50, My: 10, Mz: 3 }, m);
    expect(id(t, "6.17")).toBeCloseTo(2.5 / ft0d + 15 / fmd + (0.7 * 9) / fmzd, 10);
    expect(id(t, "6.18")).toBeCloseTo(2.5 / ft0d + (0.7 * 15) / fmd + 9 / fmzd, 10);
  });
});

describe("member stability (core 3.2.0 scenarios 9-11)", () => {
  test("9 slender: the weak axis buckles first", () => {
    const [y, z] = checks.buckling({ N: -50, My: 0, Mz: 0 }, m, { y: 4000, z: 4000 });
    expect(z.utilization).toBeGreaterThan(y.utilization);
    // by hand: λz = 4000 / (100/√12) = 138.6, λrel,z = 138.6/π · √(21/7400) = 2.350
    const lr = (4000 / (100 / Math.sqrt(12)) / Math.PI) * Math.sqrt(21 / 7400);
    const k = 0.5 * (1 + 0.2 * (lr - 0.3) + lr ** 2);
    expect(z.utilization).toBeCloseTo(2.5 / (fc0d / (k + Math.sqrt(k * k - lr * lr))), 10);
  });
  test("10 stocky (both λrel ≤ 0.3): no eqs (6.23)/(6.24), so (6.19)/(6.20) apply", () => {
    expect(checks.buckling({ N: -50, My: 1, Mz: 0 }, m, { y: 300, z: 300 })).toEqual([]);
    const member: Member = { ...m, kcr: 0.67, lengths: { y: 0.3, z: 0.3, lateral: 0.3 }, nodeLoaded: false };
    const ids = checkMember(member, [{ x: 0, N: -50, My: 1, Mz: 0, Vz: 0, Vy: 0 }]).map((c) => c.id);
    expect(ids).toContain("6.19");
    expect(ids).not.toContain("6.23");
  });
  test("11 km sits on the bending term about y in eq. (6.24)", () => {
    const [y, z] = checks.buckling({ N: -50, My: 5, Mz: 0 }, m, { y: 4000, z: 4000 });
    const ky = checks.instability(4000, 200 / Math.sqrt(12), C24).kc;
    const kz = checks.instability(4000, 100 / Math.sqrt(12), C24).kc;
    expect(y.utilization - 2.5 / (ky * fc0d)).toBeCloseTo(7.5 / fmd, 10);
    expect(z.utilization - 2.5 / (kz * fc0d)).toBeCloseTo((0.7 * 7.5) / fmd, 10);
  });
});

describe("clauses core 3.2.0 lacked", () => {
  test("shear with the cracked width kcr b, eq. (6.13)", () => {
    const tau = (1.5 * 10e3) / (0.67 * 100 * 200);
    expect(checks.shear(10, m, 0.67, "z").utilization).toBeCloseTo(tau / ((0.8 * 4) / 1.3), 10);
  });
  test("bearing: lef = l + 30 mm a side capped by the end distance, kc,90 = 1.5 on a discrete support", () => {
    const b = checks.bearing(20, { ...m, section: { b: 50, h: 150 } }, { length: 100, ends: [20, 1e3], support: "discrete", l1: 5e3 });
    // lef = 100 + 20 + 30 = 150 mm; σ = 20e3 / (50 · 150) = 2.667; fc,90,d = 0.8 · 2.5 / 1.3
    expect(b.utilization).toBeCloseTo(20e3 / (50 * 150) / (1.5 * ((0.8 * 2.5) / 1.3)), 10);
    const short = checks.bearing(20, { ...m, section: { b: 50, h: 150 } }, { length: 100, ends: [20, 1e3], support: "discrete", l1: 200 });
    expect(short.values.find((x) => x.symbol === "kc,90")!.value).toBe(1); // l1 < 2h
  });
  test("lateral torsional buckling, eqs (6.32)-(6.34)", () => {
    const c = checks.lateralTorsional({ N: 0, My: 3, Mz: 0 }, { ...m, section: { b: 50, h: 200 } }, 3000, 3000);
    const crit = (0.78 * 50 ** 2 * 7400) / (200 * 3000);
    const kcrit = 1.56 - 0.75 * Math.sqrt(24 / crit);
    expect(c.id).toBe("6.33");
    expect(c.utilization).toBeCloseTo(3e6 / ((50 * 200 ** 2) / 6) / (kcrit * fmd), 10);
  });
  test("9.2.1(1): a truss loaded at its nodes limits eqs (6.19)/(6.20) to 0.9", () => {
    const member: Member = { ...m, kcr: 0.67, lengths: { y: 0.3, z: 0.3, lateral: 0.3 }, nodeLoaded: true };
    const c = checkMember(member, [{ x: 0, N: -50, My: 1, Mz: 0, Vz: 0, Vy: 0 }]).find((x) => x.id === "6.19")!;
    expect(c.limit).toBe(0.9);
  });
});

describe("stations from core's element forces", () => {
  test("end shears extrapolated from element middles are exact for a uniform load", () => {
    // a 4 m line in 4 elements under q = 2 kN/m: V(x) = 4 - 2x, so the middles read 3, 1, -1, -3
    const mids = [3, 1, -1, -3];
    const elementForces = mids.map((vz, i) => ({
      N: [-10, -10] as [number, number], // core: compression positive
      Vy: [0, 0] as [number, number], Vz: [vz, vz] as [number, number], Mx: [0, 0] as [number, number],
      My: [-(4 * i - i * i), -(4 * (i + 1) - (i + 1) ** 2)] as [number, number], Mz: [0, 0] as [number, number],
    }));
    const s = stationsOf({ elementIndices: [0, 1, 2, 3], elementForces }, 4);
    expect(s[0]).toMatchObject({ x: 0, N: 10, Vz: 4 });
    expect(s[s.length - 1]).toMatchObject({ x: 4, Vz: -4 });
    expect(s[1].Vz).toBe(2); // x = 1 m
  });
  test("checkMember keeps the worst station of each equation", () => {
    const member: Member = { ...m, kcr: 0.67, lengths: { y: 2, z: 2, lateral: 2 }, nodeLoaded: false };
    const c = checkMember(member, [
      { x: 0, N: 20, My: 1, Mz: 0, Vz: 0, Vy: 0 },
      { x: 1, N: 20, My: 4, Mz: 0, Vz: 0, Vy: 0 },
    ]).find((x) => x.id === "6.17")!;
    expect(c.at).toBe("x = 1.000 m");
  });
});
